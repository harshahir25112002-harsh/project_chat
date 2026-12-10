import frappe
from frappe import _
from frappe.utils import cint, get_fullname

from project_chat.permissions import get_settings, is_project_member


# ---------------------------------------------------------------------------
# Project
# ---------------------------------------------------------------------------
def project_validate(doc, method=None):
	"""ERPNext emails a 'portal invitation' to every user in the Users table.
	Internal (System) users don't need it, so mark it as already sent."""
	for row in doc.get("users") or []:
		if row.user and not row.welcome_email_sent:
			if frappe.db.get_value("User", row.user, "user_type") == "System User":
				row.welcome_email_sent = 1


def project_on_update(doc, method=None):
	from project_chat.api import broadcast, chat_admin_ids, post_system_message

	before = doc.get_doc_before_save()
	old = {r.user for r in (before.get("users") if before else []) if r.user}
	new = {r.user for r in doc.get("users") or [] if r.user}
	added, removed = new - old, old - new
	if not added and not removed:
		return

	for user in added:
		post_system_message(doc.name, _("{0} joined the project").format(get_fullname(user)))
	for user in removed:
		post_system_message(doc.name, _("{0} was removed from the project").format(get_fullname(user)))

	broadcast("pc_members", {"project": doc.name}, new | old | set(chat_admin_ids()))


def project_onload(doc, method=None):
	"""Tell the form whether the current user may see this project's chat."""
	from project_chat.api import can_read

	doc.set_onload("pc_chat_access", 1 if (not doc.is_new() and can_read(doc.name)) else 0)


def task_onload(doc, method=None):
	from project_chat.api import can_read

	doc.set_onload("pc_chat_access", 1 if (doc.get("project") and can_read(doc.project)) else 0)


def add_user_to_project(project, user):
	project_doc = frappe.get_doc("Project", project)
	if any(r.user == user for r in project_doc.get("users") or []):
		return
	project_doc.append("users", {"user": user, "welcome_email_sent": 1})
	project_doc.flags.ignore_permissions = True
	project_doc.save(ignore_permissions=True)


# ---------------------------------------------------------------------------
# ToDo (assignments)
# ---------------------------------------------------------------------------
def todo_on_update(doc, method=None):
	"""Assigning a Project (or a Task of a Project) to someone adds them to the
	Project's Users table, which gives them the project, its chat and its tasks."""
	if doc.reference_type not in ("Project", "Task") or not doc.reference_name or not doc.allocated_to:
		return
	if doc.status != "Open":
		return

	before = doc.get_doc_before_save()
	if before and before.status == "Open":
		return  # not a new assignment

	if doc.reference_type == "Project":
		if frappe.db.exists("Project", doc.reference_name) and not is_project_member(
			doc.reference_name, doc.allocated_to
		):
			add_user_to_project(doc.reference_name, doc.allocated_to)
		return

	task = frappe.db.get_value("Task", doc.reference_name, ["project", "subject"], as_dict=True)
	if not task or not task.project:
		return

	if cint(get_settings().get("auto_add_assignee_to_project")) and not is_project_member(
		task.project, doc.allocated_to
	):
		add_user_to_project(task.project, doc.allocated_to)

	from project_chat.api import post_assignment_note

	post_assignment_note(task.project, task.subject, get_fullname(doc.allocated_to))


# ---------------------------------------------------------------------------
# Task
# ---------------------------------------------------------------------------
def task_validate(doc, method=None):
	"""'Completed By' must be a member of the task's project (the project's Users table)."""
	if not doc.get("completed_by") or not doc.get("project"):
		return
	if not (doc.is_new() or doc.has_value_changed("completed_by") or doc.has_value_changed("project")):
		return
	if not is_project_member(doc.project, doc.completed_by):
		frappe.throw(
			_("Completed By: {0} is not a member of project {1}. Choose a user from the project's Users table.").format(
				frappe.bold(get_fullname(doc.completed_by)), frappe.bold(doc.project)
			)
		)


def add_users_to_project(project, users):
	"""Add several users to a project's Users table with one save. Returns how many were added."""
	if not project or not users or not frappe.db.exists("Project", project):
		return 0
	project_doc = frappe.get_doc("Project", project)
	existing = {r.user for r in project_doc.get("users") or []}
	new = [
		u
		for u in dict.fromkeys(users)
		if u and u not in existing and frappe.db.get_value("User", u, "enabled")
	]
	if not new:
		return 0
	for u in new:
		project_doc.append("users", {"user": u, "welcome_email_sent": 1})
	project_doc.flags.ignore_permissions = True
	project_doc.save(ignore_permissions=True)
	return len(new)


def sync_task_assignees(doc):
	"""Everyone assigned to the task must be in the task's project
	(also when the project is set or changed after the task was assigned)."""
	if not doc.get("project") or not cint(get_settings().get("auto_add_assignee_to_project")):
		return
	from project_chat.permissions import get_assignees

	add_users_to_project(doc.project, get_assignees(doc))


def task_on_update(doc, method=None):
	if not doc.project:
		return
	sync_task_assignees(doc)
	before = doc.get_doc_before_save()
	if before and before.status != doc.status and doc.status == "Completed":
		from project_chat.api import post_system_message

		post_system_message(
			doc.project,
			_("✅ Task “{0}” completed by {1}").format(
				doc.subject, get_fullname(doc.get("completed_by") or frappe.session.user)
			),
		)


# ---------------------------------------------------------------------------
# File: project logo uploaded / removed in the Project sidebar -> update open chats
# ---------------------------------------------------------------------------
def project_file_changed(doc, method=None):
	if doc.get("attached_to_doctype") != "Project" or not doc.get("attached_to_name"):
		return
	from project_chat.api import IMAGE_EXT, broadcast, get_project_images, recipients

	if not (doc.get("file_url") or "").lower().split("?")[0].endswith(IMAGE_EXT):
		return
	project = doc.attached_to_name
	if not frappe.db.exists("Project", project):
		return
	broadcast(
		"pc_project_image",
		{"project": project, "image": get_project_images([project]).get(project)},
		recipients(project),
	)
