import frappe

from project_chat.api import _sync_assignees
from project_chat.events import add_users_to_project


def execute():
	"""One time: add users with an open Task assignment to the Task's project."""
	if not frappe.db.get_single_value("Project Chat Settings", "auto_add_assignee_to_project"):
		return
	_sync_assignees(add_users_to_project)
