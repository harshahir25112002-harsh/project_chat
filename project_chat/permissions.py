"""
Visibility rules
================

Project
    Visible to: users in the project's "Users" table, the project creator,
    and Full Access roles (Project Chat Settings).

Task
    Visible to: users the task is assigned to, the task creator,
    Full Access roles, and - only if enabled in Project Chat Settings -
    every member of the task's project.

Project Chat Message
    Visible only to members of the project (the "Users" table).
    Full Access roles can read chats only if enabled in settings.
"""

import json

import frappe
from frappe.utils import cint

DEFAULT_SETTINGS = frappe._dict(
	full_access_roles="System Manager\nProjects Manager",
	members_see_all_tasks=0,
	auto_add_assignee_to_project=1,
	full_access_can_read_chat=0,
	notify_on_new_message=0,
	bell_for_every_message=1,
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def get_settings():
	try:
		return frappe.get_cached_doc("Project Chat Settings")
	except Exception:
		# DocType not migrated yet (e.g. during install) -> safe defaults
		return DEFAULT_SETTINGS


def get_full_access_roles():
	raw = get_settings().get("full_access_roles") or ""
	return {r.strip() for r in raw.splitlines() if r.strip()}


# Admins: see every project, task and chat, can send in any chat and delete any message
CHAT_ADMIN_ROLES = {"System Manager"}


def is_chat_admin(user=None):
	user = user or frappe.session.user
	if user == "Administrator":
		return True
	return bool(CHAT_ADMIN_ROLES & set(frappe.get_roles(user)))


def has_full_access(user=None):
	user = user or frappe.session.user
	if is_chat_admin(user):
		return True
	return bool(get_full_access_roles() & set(frappe.get_roles(user)))


def can_read_all_chats(user=None):
	user = user or frappe.session.user
	if is_chat_admin(user):
		return True
	return has_full_access(user) and cint(get_settings().get("full_access_can_read_chat"))


def is_project_member(project, user=None):
	user = user or frappe.session.user
	if not project or not user:
		return False
	return bool(
		frappe.db.exists(
			"Project User",
			{"parenttype": "Project", "parentfield": "users", "parent": project, "user": user},
		)
	)


def get_assignees(doc):
	try:
		return json.loads(doc.get("_assign") or "[]") or []
	except Exception:
		return []


def _members_subquery(user):
	u = frappe.db.escape(user)
	return (
		"select `pu`.`parent` from `tabProject User` `pu` "
		f"where `pu`.`parenttype` = 'Project' and `pu`.`parentfield` = 'users' and `pu`.`user` = {u}"
	)


def _like_escape(value):
	return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


# ---------------------------------------------------------------------------
# Project
# ---------------------------------------------------------------------------
def project_query(user=None, doctype=None):
	user = user or frappe.session.user
	if has_full_access(user):
		return ""
	u = frappe.db.escape(user)
	return f"(`tabProject`.`owner` = {u} or `tabProject`.`name` in ({_members_subquery(user)}))"


def project_has_permission(doc, ptype=None, user=None, debug=False):
	user = user or frappe.session.user
	if has_full_access(user):
		return True
	if doc.is_new() or doc.owner == user:
		return True
	return is_project_member(doc.name, user)


# ---------------------------------------------------------------------------
# Task
# ---------------------------------------------------------------------------
def task_query(user=None, doctype=None):
	user = user or frappe.session.user
	if has_full_access(user):
		return ""

	u = frappe.db.escape(user)
	assign_like = frappe.db.escape('%"' + _like_escape(user) + '"%')
	conditions = [
		f"`tabTask`.`owner` = {u}",
		f"`tabTask`.`_assign` like {assign_like}",
		# Completing a task closes its assignment (ToDo -> Closed) and clears _assign;
		# the assignee must still see their completed task.
		"`tabTask`.`name` in (select `td`.`reference_name` from `tabToDo` `td` "
		f"where `td`.`reference_type` = 'Task' and `td`.`allocated_to` = {u} "
		"and `td`.`status` in ('Open', 'Closed'))",
	]
	if cint(get_settings().get("members_see_all_tasks")):
		conditions.append(f"`tabTask`.`project` in ({_members_subquery(user)})")

	return "(" + " or ".join(conditions) + ")"


def task_has_permission(doc, ptype=None, user=None, debug=False):
	user = user or frappe.session.user
	if has_full_access(user):
		return True

	if doc.is_new():
		# Creating a task: allowed without a project, or inside a project you belong to
		if not doc.get("project"):
			return True
		return is_project_member(doc.project, user) or (
			frappe.db.get_value("Project", doc.project, "owner") == user
		)

	if doc.owner == user or user in get_assignees(doc):
		return True

	# Assigned before (assignment closed when the task was completed)
	if frappe.db.exists(
		"ToDo",
		{
			"reference_type": "Task",
			"reference_name": doc.name,
			"allocated_to": user,
			"status": ["in", ["Open", "Closed"]],
		},
	):
		return True

	if cint(get_settings().get("members_see_all_tasks")) and is_project_member(doc.get("project"), user):
		return True

	return False


# ---------------------------------------------------------------------------
# Project Chat Message (desk list / report access)
# ---------------------------------------------------------------------------
def chat_message_query(user=None, doctype=None):
	user = user or frappe.session.user
	if can_read_all_chats(user):
		return ""
	return f"`tabProject Chat Message`.`project` in ({_members_subquery(user)})"


def chat_message_has_permission(doc, ptype=None, user=None, debug=False):
	user = user or frappe.session.user
	if can_read_all_chats(user):
		return True
	return is_project_member(doc.get("project"), user)
