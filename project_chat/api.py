import frappe
from frappe import _
from frappe.utils import cint, get_datetime, get_fullname

from project_chat.permissions import can_read_all_chats, has_full_access, is_project_member

IMAGE_EXT = (".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp")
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
	"creation",
]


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


def can_read(project, user=None):
	user = user or frappe.session.user
	return is_project_member(project, user) or can_read_all_chats(user)


def require_member(project):
	if not project or not is_project_member(project):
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
		"is_image": bool(url and url.lower().split("?")[0].endswith(IMAGE_EXT)),
		"creation": str(d.get("creation")),
	}
	if project_name:
		data["project_name"] = project_name
	return data


def broadcast(event, data, users, after_commit=True):
	for user in set(u for u in users if u):
		frappe.publish_realtime(event, data, user=user, after_commit=after_commit)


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
	project_name = frappe.db.get_value("Project", project, "project_name")
	broadcast("pc_message", serialize(doc, project_name), member_ids(project))


# ---------------------------------------------------------------------------
# Whitelisted API
# ---------------------------------------------------------------------------
@frappe.whitelist()
def get_conversations():
	"""Sidebar: every project chat the current user is a member of.
	Administrator (and Full Access Roles, if allowed in settings) see every project's chat."""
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
		unread = 0
		if is_member:
			unread_filters = {"project": name, "sender": ("!=", user), "message_type": "Text"}
			if reads.get(name):
				unread_filters["creation"] = (">", reads[name])
			unread = frappe.db.count("Project Chat Message", unread_filters)
		out.append(
			{
				"name": name,
				"project_name": p.project_name or name,
				"status": p.status,
				"percent_complete": p.percent_complete,
				"member": is_member,
				"last_message": serialize(last[0]) if last else None,
				"unread": unread,
				"activity": str(last[0].creation if last else p.modified),
			}
		)

	out.sort(key=lambda c: c["activity"], reverse=True)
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
		res.update(
			{
				"project": frappe.db.get_value(
					"Project", project, ["name", "project_name", "status", "percent_complete"], as_dict=True
				),
				"members": get_chat_members(project),
				"reads": _get_reads(project),
				"can_send": is_project_member(project),
			}
		)
	return res


def _get_reads(project):
	return {
		r.user: str(r.last_read_on)
		for r in frappe.get_all(
			"Project Chat Read", filters={"project": project}, fields=["user", "last_read_on"]
		)
		if r.last_read_on
	}


@frappe.whitelist(methods=["POST"])
def send_message(project, message=None, attachment=None, client_id=None):
	require_member(project)
	user = frappe.session.user
	message = (message or "").strip()

	if not message and not attachment:
		frappe.throw(_("Message is empty"))
	if len(message) > MAX_MESSAGE_LENGTH:
		frappe.throw(_("Message is too long (max {0} characters)").format(MAX_MESSAGE_LENGTH))

	attachment_name = None
	if attachment:
		file = frappe.db.get_value(
			"File",
			{"file_url": attachment, "owner": user},
			["name", "file_name"],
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
		}
	).insert(ignore_permissions=True)

	_set_read(project, user, doc.creation)

	data = serialize(doc, frappe.db.get_value("Project", project, "project_name"))
	data["client_id"] = client_id
	broadcast("pc_message", data, member_ids(project))
	return data


@frappe.whitelist(methods=["POST"])
def mark_read(project):
	user = frappe.session.user
	if not is_project_member(project, user):
		return
	last = frappe.db.get_value(
		"Project Chat Message", {"project": project}, "creation", order_by="creation desc"
	)
	if last and _set_read(project, user, last):
		broadcast(
			"pc_read",
			{"project": project, "user": user, "last_read_on": str(last)},
			member_ids(project),
		)


@frappe.whitelist(methods=["POST"])
def typing(project):
	user = frappe.session.user
	if not is_project_member(project, user):
		return
	others = [u for u in member_ids(project) if u != user]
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
	if doc.sender != user and not has_full_access(user):
		frappe.throw(_("You can only delete your own messages."), frappe.PermissionError)
	project = doc.project
	doc.delete(ignore_permissions=True)
	broadcast("pc_deleted", {"project": project, "name": name}, member_ids(project))
