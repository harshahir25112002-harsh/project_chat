import json

import frappe
from frappe import _
from frappe.utils import cint, get_datetime, get_fullname, now_datetime, time_diff_in_seconds

from project_chat.permissions import (
	can_read_all_chats,
	get_admin_roles,
	is_chat_admin,
	is_project_member,
)

# Image types a browser can show (.jfif / .pjpeg / .pjp are JPEG files with another name)
IMAGE_EXT = (".png", ".jpg", ".jpeg", ".jfif", ".pjpeg", ".pjp", ".gif", ".webp", ".avif", ".svg", ".bmp", ".ico")
MAX_MESSAGE_LENGTH = 5000
MSG_FIELDS = [
	"name",
	"project",
	"sender",
	"sender_name",
	"message",
	"message_type",
	"attachment",
	"attachment_name",
	"attachment_size",
	"mentions",
	"creation",
]
ALL = "__all__"  # "@all" mention token


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def get_chat_members(project):
	"""Chat members = users in the Project's "Users" table."""
	rows = frappe.get_all(
		"Project User",
		filters={"parenttype": "Project", "parentfield": "users", "parent": project},
		fields=["user", "full_name"],
		order_by="idx asc",
	)
	users = [r.user for r in rows if r.user]
	info = {}
	if users:
		for u in frappe.get_all(
			"User", filters={"name": ("in", users)}, fields=["name", "full_name", "user_image"]
		):
			info[u.name] = u

	out, seen = [], set()
	for r in rows:
		if not r.user or r.user in seen:
			continue
		seen.add(r.user)
		u = info.get(r.user) or frappe._dict()
		out.append(
			{
				"user": r.user,
				"full_name": u.get("full_name") or r.full_name or r.user,
				"image": u.get("user_image"),
			}
		)
	return out


def member_ids(project):
	return [m["user"] for m in get_chat_members(project)]


def chat_admin_ids():
	"""Enabled users with one of the Admin Roles (Project Chat Settings) + Administrator."""
	roles = list(get_admin_roles())
	users = set(
		frappe.get_all(
			"Has Role",
			filters={"role": ("in", roles), "parenttype": "User"},
			pluck="parent",
		)
		if roles
		else []
	)
	users.add("Administrator")
	return frappe.get_all(
		"User", filters={"name": ("in", list(users)), "enabled": 1}, pluck="name"
	)


def recipients(project):
	"""Who receives live updates of a project chat: its members + admins."""
	return list(set(member_ids(project)) | set(chat_admin_ids()))


def can_read(project, user=None):
	user = user or frappe.session.user
	return is_project_member(project, user) or can_read_all_chats(user)


def can_send(project, user=None):
	user = user or frappe.session.user
	return is_project_member(project, user) or is_chat_admin(user)


def require_sender(project):
	if not project or not frappe.db.exists("Project", project) or not can_send(project):
		frappe.throw(_("Only members of this project can send messages."), frappe.PermissionError)


def serialize(d, project_name=None):
	url = d.get("attachment")
	data = {
		"name": d.get("name"),
		"project": d.get("project"),
		"sender": d.get("sender"),
		"sender_name": d.get("sender_name") or d.get("sender"),
		"message": d.get("message") or "",
		"message_type": d.get("message_type") or "Text",
		"attachment": url,
		"attachment_name": d.get("attachment_name"),
		"attachment_size": d.get("attachment_size"),
		"mentions": _parse_mentions(d.get("mentions")),
		"is_image": bool(url and url.lower().split("?")[0].endswith(IMAGE_EXT)),
		"creation": str(d.get("creation")),
	}
	if project_name:
		data["project_name"] = project_name
	return data


def _parse_mentions(value):
	if not value:
		return []
	if isinstance(value, (list, tuple)):
		return list(value)
	try:
		parsed = json.loads(value)
		return parsed if isinstance(parsed, list) else []
	except Exception:
		return []


def _clean_mentions(project, mentions, sender):
	"""Keep only real members of the project (and the @all token)."""
	wanted = _parse_mentions(mentions)
	if not wanted:
		return []
	members = set(member_ids(project))
	out = [ALL] if ALL in wanted else []
	for user in wanted:
		if user != ALL and user in members and user != sender and user not in out:
			out.append(user)
	return out


def broadcast(event, data, users, after_commit=True):
	for user in set(u for u in users if u):
		frappe.publish_realtime(event, data, user=user, after_commit=after_commit)


def _broadcast_message(doc, project, client_id=None):
	members = member_ids(project)
	data = serialize(doc, frappe.db.get_value("Project", project, "project_name"))
	data["members"] = members  # client uses this to show popups only to members
	if client_id:
		data["client_id"] = client_id
	broadcast("pc_message", data, set(members) | set(chat_admin_ids()))
	return data


def _set_read(project, user, last):
	name = frappe.db.get_value("Project Chat Read", {"project": project, "user": user})
	if name:
		current = frappe.db.get_value("Project Chat Read", name, "last_read_on")
		if current and get_datetime(current) >= get_datetime(last):
			return False
		frappe.db.set_value("Project Chat Read", name, "last_read_on", last, update_modified=False)
	else:
		frappe.get_doc(
			{"doctype": "Project Chat Read", "project": project, "user": user, "last_read_on": last}
		).insert(ignore_permissions=True)
	return True


def post_system_message(project, text):
	"""Post an automatic message (member joined, task assigned, ...) into a project chat."""
	if not project or not frappe.db.exists("Project", project):
		return
	doc = frappe.get_doc(
		{
			"doctype": "Project Chat Message",
			"project": project,
			"sender": frappe.session.user,
			"sender_name": get_fullname(frappe.session.user),
			"message": text,
			"message_type": "System",
		}
	).insert(ignore_permissions=True)
	_broadcast_message(doc, project)


def _join_names(names):
	return names[0] if len(names) < 2 else ", ".join(names[:-1]) + " & " + names[-1]


def _split_names(text):
	return [n.strip() for n in text.replace(" & ", ", ").split(", ") if n.strip()]


def post_assignment_note(project, subject, fullname):
	"""'📌 Task “X” assigned to Harsh'. If the newest message in the chat is the same note
	for the same task (less than 10 minutes old), add the name to it instead of a new line:
	'📌 Task “X” assigned to Harsh & Roshni Sompura'."""
	if not project or not frappe.db.exists("Project", project):
		return
	prefix = _("📌 Task “{0}” assigned to").format(subject) + " "
	last = frappe.get_all(
		"Project Chat Message",
		filters={"project": project},
		fields=["name", "message", "message_type", "creation"],
		order_by="creation desc",
		limit=1,
	)
	if last:
		last = last[0]
		text = last.message or ""
		if (
			last.message_type == "System"
			and text.startswith(prefix)
			and time_diff_in_seconds(now_datetime(), last.creation) < 600
		):
			names = _split_names(text[len(prefix) :])
			if fullname in names:
				return
			names.append(fullname)
			frappe.db.set_value(
				"Project Chat Message", last.name, "message", prefix + _join_names(names), update_modified=False
			)
			doc = frappe.get_doc("Project Chat Message", last.name)
			data = serialize(doc, frappe.db.get_value("Project", project, "project_name"))
			broadcast("pc_updated", data, set(member_ids(project)) | set(chat_admin_ids()))
			return
	post_system_message(project, prefix + fullname)


def _get_reads(project):
	return {
		r.user: str(r.last_read_on)
		for r in frappe.get_all(
			"Project Chat Read", filters={"project": project}, fields=["user", "last_read_on"]
		)
		if r.last_read_on
	}


# ---------------------------------------------------------------------------
# Project picture ("DP") for the chat, taken from the Project's sidebar attachments
# ---------------------------------------------------------------------------
def get_project_images(projects):
	"""{project: image_url}

	The picture is an image attached to the Project (sidebar → Attachments):
	  * an image whose file name contains "logo" wins,
	  * otherwise the most recently attached image.
	Files sent in the chat are also attached to the Project, so they are skipped.
	"""
	projects = [p for p in (projects or []) if p]
	if not projects:
		return {}

	files = frappe.get_all(
		"File",
		filters={"attached_to_doctype": "Project", "attached_to_name": ("in", projects), "is_folder": 0},
		fields=["attached_to_name", "file_url", "file_name"],
		order_by="creation desc",
	)
	files = [f for f in files if f.file_url and f.file_url.lower().split("?")[0].endswith(IMAGE_EXT)]
	if not files:
		return {}

	chat_files = set(
		frappe.get_all(
			"Project Chat Message",
			filters={"attachment": ("in", list({f.file_url for f in files}))},
			pluck="attachment",
		)
	)

	out = {}
	for f in files:  # newest first
		if f.file_url in chat_files:
			continue
		is_logo = "logo" in (f.file_name or f.file_url).lower()
		current = out.get(f.attached_to_name)
		if current is None or (is_logo and not current["logo"]):
			out[f.attached_to_name] = {"url": f.file_url, "logo": is_logo}
	return {project: v["url"] for project, v in out.items()}


# ---------------------------------------------------------------------------
# Whitelisted API
# ---------------------------------------------------------------------------
@frappe.whitelist()
def get_conversations():
	"""Sidebar: every project chat the current user is a member of.
	Chat Admins (Administrator + Admin Roles) see every project's chat."""
	user = frappe.session.user
	member_of = set(
		frappe.get_all(
			"Project User",
			filters={"parenttype": "Project", "parentfield": "users", "user": user},
			pluck="parent",
		)
	)
	if can_read_all_chats(user):
		projects = frappe.get_all("Project", order_by="modified desc", limit=1000, pluck="name")
	else:
		projects = list(member_of)
	if not projects:
		return []

	admin = is_chat_admin(user)
	pdata = {
		p.name: p
		for p in frappe.get_all(
			"Project",
			filters={"name": ("in", projects)},
			fields=["name", "project_name", "status", "percent_complete", "modified"],
		)
	}
	reads = {
		r.project: r.last_read_on
		for r in frappe.get_all(
			"Project Chat Read",
			filters={"user": user, "project": ("in", projects)},
			fields=["project", "last_read_on"],
		)
	}

	images = get_project_images(projects)

	out = []
	for name in projects:
		p = pdata.get(name)
		if not p:
			continue
		last = frappe.get_all(
			"Project Chat Message",
			filters={"project": name},
			fields=MSG_FIELDS,
			order_by="creation desc",
			limit=1,
		)
		is_member = name in member_of
		unread = unread_mentions = 0
		if is_member:
			unread_filters = {"project": name, "sender": ("!=", user), "message_type": "Text"}
			if reads.get(name):
				unread_filters["creation"] = (">", reads[name])
			unread = frappe.db.count("Project Chat Message", unread_filters)
			if unread:
				for token in (user, ALL):
					unread_mentions += frappe.db.count(
						"Project Chat Message",
						{**unread_filters, "mentions": ("like", f'%"{token}"%')},
					)
		out.append(
			{
				"name": name,
				"project_name": p.project_name or name,
				"image": images.get(name),
				"status": p.status,
				"percent_complete": p.percent_complete,
				"member": is_member,
				"can_send": is_member or admin,
				"last_message": serialize(last[0]) if last else None,
				"unread": unread,
				"mentions": unread_mentions,
				"activity": str(last[0].creation if last else p.modified),
			}
		)

	# Projects with a logo first, then the rest; newest activity first in each group
	out.sort(key=lambda c: (1 if c["image"] else 0, c["activity"]), reverse=True)
	return out


@frappe.whitelist()
def get_messages(project, before=None, after=None, limit=40):
	if not project or not frappe.db.exists("Project", project):
		return {"no_access": True}
	if not can_read(project):
		return {"no_access": True}

	limit = min(max(cint(limit) or 40, 1), 200)
	filters = {"project": project}

	if after:
		filters["creation"] = (">", after)
		rows = frappe.get_all(
			"Project Chat Message", filters=filters, fields=MSG_FIELDS, order_by="creation asc", limit=200
		)
		return {"messages": [serialize(r) for r in rows], "reads": _get_reads(project)}

	if before:
		filters["creation"] = ("<", before)

	rows = frappe.get_all(
		"Project Chat Message", filters=filters, fields=MSG_FIELDS, order_by="creation desc", limit=limit
	)
	res = {
		"messages": [serialize(r) for r in reversed(rows)],
		"has_more": len(rows) == limit,
	}

	if not before:
		info = frappe.db.get_value(
			"Project", project, ["name", "project_name", "status", "percent_complete"], as_dict=True
		)
		info["image"] = get_project_images([project]).get(project)
		res.update(
			{
				"project": info,
				"members": get_chat_members(project),
				"reads": _get_reads(project),
				"can_send": can_send(project),
				"is_member": is_project_member(project),
				"is_admin": is_chat_admin(),
			}
		)
	return res


@frappe.whitelist(methods=["POST"])
def send_message(project, message=None, attachment=None, client_id=None, mentions=None):
	require_sender(project)
	user = frappe.session.user
	message = (message or "").strip()
	mention_list = _clean_mentions(project, mentions, user)

	if not message and not attachment:
		frappe.throw(_("Message is empty"))
	if len(message) > MAX_MESSAGE_LENGTH:
		frappe.throw(_("Message is too long (max {0} characters)").format(MAX_MESSAGE_LENGTH))

	attachment_name = attachment_size = None
	if attachment:
		file = frappe.db.get_value(
			"File",
			{"file_url": attachment, "owner": user},
			["name", "file_name", "file_size"],
			as_dict=True,
			order_by="creation desc",
		)
		if not file:
			frappe.throw(_("Attachment not found"))
		# Attach the file to the Project so only people who can open the project can download it
		frappe.db.set_value(
			"File", file.name, {"attached_to_doctype": "Project", "attached_to_name": project}
		)
		attachment_name = file.file_name
		attachment_size = file.file_size

	doc = frappe.get_doc(
		{
			"doctype": "Project Chat Message",
			"project": project,
			"sender": user,
			"sender_name": get_fullname(user),
			"message": message,
			"message_type": "Text",
			"attachment": attachment,
			"attachment_name": attachment_name,
			"attachment_size": attachment_size,
			"mentions": json.dumps(mention_list) if mention_list else None,
		}
	).insert(ignore_permissions=True)

	_set_read(project, user, doc.creation)

	# ERPNext notification bell for members (works for offline users too)
	try:
		from project_chat.notifications import queue_message_notifications

		queue_message_notifications(doc, mention_list)
	except Exception:
		frappe.log_error(title="Project Chat: could not queue bell notification")
	return _broadcast_message(doc, project, client_id)


@frappe.whitelist(methods=["POST"])
def mark_read(project):
	user = frappe.session.user
	if not can_send(project, user):
		return
	last = frappe.db.get_value(
		"Project Chat Message", {"project": project}, "creation", order_by="creation desc"
	)
	if last and _set_read(project, user, last):
		broadcast(
			"pc_read",
			{"project": project, "user": user, "last_read_on": str(last)},
			recipients(project),
		)

	# Reading the chat clears its entries in the notification bell
	try:
		from project_chat.notifications import mark_chat_notifications_read

		mark_chat_notifications_read(project, user)
	except Exception:
		frappe.log_error(title="Project Chat: could not mark bell notifications read")


@frappe.whitelist(methods=["POST"])
def typing(project):
	user = frappe.session.user
	if not can_send(project, user):
		return
	others = [u for u in recipients(project) if u != user]
	broadcast(
		"pc_typing",
		{"project": project, "user": user, "full_name": get_fullname(user)},
		others,
		after_commit=False,
	)


@frappe.whitelist(methods=["POST"])
def delete_message(name):
	doc = frappe.get_doc("Project Chat Message", name)
	user = frappe.session.user
	if doc.sender != user and not is_chat_admin(user):
		frappe.throw(_("You can only delete your own messages."), frappe.PermissionError)
	project = doc.project
	attachment = doc.attachment
	doc.delete(ignore_permissions=True)
	# "Delete for everyone" also removes the sent file (unless another message still uses it)
	if attachment and not frappe.db.exists("Project Chat Message", {"attachment": attachment}):
		for file_name in frappe.get_all(
			"File",
			filters={"file_url": attachment, "attached_to_doctype": "Project", "attached_to_name": project},
			pluck="name",
		):
			frappe.delete_doc("File", file_name, ignore_permissions=True)
	broadcast("pc_deleted", {"project": project, "name": name}, recipients(project))


# ---------------------------------------------------------------------------
# Task "Completed By": only the members of the task's project
# ---------------------------------------------------------------------------
@frappe.whitelist()
@frappe.validate_and_sanitize_search_inputs
def project_member_query(doctype, txt, searchfield, start, page_len, filters):
	project = (filters or {}).get("project")
	if not project or not frappe.has_permission("Project", "read", project):
		return []
	return frappe.db.sql(
		"""
		select `u`.`name`, `u`.`full_name`
		from `tabProject User` `pu`
		join `tabUser` `u` on `u`.`name` = `pu`.`user`
		where `pu`.`parenttype` = 'Project' and `pu`.`parentfield` = 'users'
			and `pu`.`parent` = %(project)s and `u`.`enabled` = 1
			and (`u`.`name` like %(txt)s or `u`.`full_name` like %(txt)s)
		order by `pu`.`idx`
		limit %(page_len)s offset %(start)s
		""",
		{"project": project, "txt": f"%{txt or ''}%", "start": cint(start), "page_len": cint(page_len) or 20},
	)


# ---------------------------------------------------------------------------
# Project Chat Settings -> "Sync now"
# ---------------------------------------------------------------------------
@frappe.whitelist(methods=["POST"])
def sync_all_assignees():
	"""Add every user with an open Task / Project assignment to that project's Users table."""
	if not (is_chat_admin() or "System Manager" in frappe.get_roles()):
		frappe.throw(_("Only Chat Admins can run the sync."), frappe.PermissionError)
	from project_chat.events import add_users_to_project

	return {"added": _sync_assignees(add_users_to_project)}


def _sync_assignees(add_users_to_project):
	todos = frappe.get_all(
		"ToDo",
		filters={"status": "Open", "reference_type": ("in", ["Task", "Project"])},
		fields=["reference_type", "reference_name", "allocated_to"],
	)
	per_project = {}
	task_projects = {}
	for t in todos:
		if not t.allocated_to or not t.reference_name:
			continue
		if t.reference_type == "Project":
			project = t.reference_name
		else:
			if t.reference_name not in task_projects:
				task_projects[t.reference_name] = frappe.db.get_value("Task", t.reference_name, "project")
			project = task_projects[t.reference_name]
		if project:
			per_project.setdefault(project, []).append(t.allocated_to)

	added = 0
	for project, users in per_project.items():
		try:
			added += add_users_to_project(project, users)
		except Exception:
			frappe.log_error(title=f"Project Chat: sync failed for {project}")
	return added
