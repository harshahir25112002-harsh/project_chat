"""
ERPNext notification bell (Notification Log) for project chat
=============================================================

* Every new message -> one bell entry per member (except the sender).
  Unread entries are grouped per project: a new message replaces the
  previous unread entry and shows "(N new messages)".
* @mention / @all -> a separate "Mention" entry (ERPNext also emails it,
  if the user's Notification Settings allow mention emails).
* Clicking the entry opens /app/project-chat/<project>.
* Opening the chat marks that project's chat notifications as read.

Runs in a background job (needs the bench worker), after the message is committed.
"""

import frappe
from frappe import _
from frappe.utils import cint, get_datetime, get_fullname

ALL = "__all__"


def chat_link(project):
	return f"/app/project-chat/{project}"


def _has_link_field():
	return frappe.get_meta("Notification Log").has_field("link")


def _notifications_enabled(user):
	try:
		from frappe.desk.doctype.notification_settings.notification_settings import (
			is_notifications_enabled,
		)

		return is_notifications_enabled(user)
	except Exception:
		return True


def _snippet(doc, limit=140):
	text = " ".join((doc.message or "").split())
	if not text and doc.attachment_name:
		text = "📎 " + doc.attachment_name
	if len(text) > limit:
		text = text[:limit].rstrip() + "…"
	return frappe.utils.escape_html(text)


def _base_filters(user, project):
	filters = {
		"for_user": user,
		"document_type": "Project",
		"document_name": project,
		"read": 0,
	}
	if _has_link_field():
		filters["link"] = chat_link(project)
	return filters


def _unread_count(user, project):
	last_read = frappe.db.get_value("Project Chat Read", {"project": project, "user": user}, "last_read_on")
	filters = {"project": project, "sender": ("!=", user), "message_type": "Text"}
	if last_read:
		filters["creation"] = (">", last_read)
	return frappe.db.count("Project Chat Message", filters)


def _already_read(user, doc):
	last_read = frappe.db.get_value(
		"Project Chat Read", {"project": doc.project, "user": user}, "last_read_on"
	)
	return bool(last_read and get_datetime(last_read) >= get_datetime(doc.creation))


def _create_log(user, doc, ntype, subject, content):
	if not frappe.db.get_value("User", user, "enabled") or not _notifications_enabled(user):
		return
	log = frappe.new_doc("Notification Log")
	log.update(
		{
			"for_user": user,
			"from_user": doc.sender,
			"type": ntype,
			"subject": subject,
			"email_content": content,
			"document_type": "Project",
			"document_name": doc.project,
		}
	)
	if _has_link_field():
		log.link = chat_link(doc.project)
	log.insert(ignore_permissions=True)


# ---------------------------------------------------------------------------
# Entry points
# ---------------------------------------------------------------------------
def queue_message_notifications(doc, mentions=None):
	frappe.enqueue(
		"project_chat.notifications.send_message_notifications",
		queue="short",
		message=doc.name,
		mentions=mentions or [],
		enqueue_after_commit=True,
	)


def send_message_notifications(message, mentions=None):
	if not frappe.db.exists("Project Chat Message", message):
		return  # deleted meanwhile
	doc = frappe.get_doc("Project Chat Message", message)
	if doc.message_type != "Text":
		return

	from project_chat.api import member_ids
	from project_chat.permissions import get_settings

	project = doc.project
	project_name = frappe.db.get_value("Project", project, "project_name") or project
	sender_name = frappe.bold(get_fullname(doc.sender))
	project_label = frappe.bold(project_name)
	snippet = _snippet(doc)

	members = set(member_ids(project))
	members.discard(doc.sender)

	mentions = mentions or []
	mentioned = {u for u in mentions if u != ALL}
	if ALL in mentions:
		mentioned |= members
	mentioned &= members

	# 1) @mentions: always a separate entry
	for user in mentioned:
		_create_log(
			user,
			doc,
			"Mention",
			_("{0} mentioned you in {1}").format(sender_name, project_label) + f": {snippet}",
			snippet,
		)

	# 2) every other message: one grouped entry per project
	if not cint(get_settings().get("bell_for_every_message", 1)):
		return
	for user in members - mentioned:
		if _already_read(user, doc):
			continue  # user is looking at the chat right now
		old = frappe.get_all(
			"Notification Log", filters={**_base_filters(user, project), "type": "Alert"}, pluck="name"
		)
		if old and _has_link_field():
			frappe.db.delete("Notification Log", {"name": ("in", old)})

		count = _unread_count(user, project)
		subject = _("{0} in {1}").format(sender_name, project_label) + f": {snippet}"
		if count > 1:
			subject += " " + _("({0} new messages)").format(count)
		_create_log(user, doc, "Alert", subject, snippet)


def mark_chat_notifications_read(project, user):
	"""Called when the user reads the chat: clear its bell entries."""
	filters = {**_base_filters(user, project), "type": ("in", ["Alert", "Mention"])}
	names = frappe.get_all("Notification Log", filters=filters, pluck="name")
	if names:
		frappe.db.set_value(
			"Notification Log", {"name": ("in", names)}, "read", 1, update_modified=False
		)
