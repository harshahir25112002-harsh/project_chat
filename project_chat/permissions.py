"""
Visibility rules
================

Chat Admin  (Administrator + every user with a role listed in
             Project Chat Settings -> "Admin Roles", default: "Project Chat Admin")
    Sees every Project, every Task and every project chat,
    can send in any chat and delete any message.

Project
    Visible to: users in the project's "Users" table, the project creator, Chat Admins.

Task
    Visible to: users the task is (or was) assigned to, the task creator, Chat Admins,
    and - only if enabled in Project Chat Settings - every member of the task's project.

Project Chat Message
    Visible only to members of the project (the "Users" table) and Chat Admins.
"""

import json

import frappe
from frappe.utils import cint

CHAT_ADMIN_ROLE = "Project Chat Admin"

DEFAULT_SETTINGS = frappe._dict(
	admin_roles=[frappe._dict(role=CHAT_ADMIN_ROLE)],
	members_see_all_tasks=0,
	auto_add_assignee_to_project=1,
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


def get_admin_roles():
	"""Roles listed in Project Chat Settings -> Admin Roles."""
	return {r.role for r in (get_settings().get("admin_roles") or []) if r.get("role")}


def is_chat_admin(user=None):
	"""Administrator, or a user with one of the Admin Roles: sees every project, task and chat,
	can send in any chat and delete any message."""
	user = user or frappe.session.user
	if user == "Administrator":
		return True
	roles = get_admin_roles()
	return bool(roles and roles & set(frappe.get_roles(user)))


# Admins see everything (kept as separate names for readability)
has_full_access = is_chat_admin
can_read_all_chats = is_chat_admin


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


# ---------------------------------------------------------------------------
# Apps screen / desktop icon: shown to every desk (System) user.
# What they see inside is still limited to their own projects.
# ---------------------------------------------------------------------------
def can_open_app():
	user = frappe.session.user
	if user == "Guest":
		return False
	return frappe.get_cached_value("User", user, "user_type") == "System User"
