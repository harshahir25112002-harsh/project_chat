import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields

from project_chat.permissions import CHAT_ADMIN_ROLE

CHAT_FIELDS = ("pc_chat_tab", "pc_chat_html")

# What the "Project Chat Admin" role may do on Project and Task
ADMIN_RIGHTS = ("read", "write", "create", "delete", "report", "export", "print", "email", "share")


def before_install():
	ensure_admin_role()


def before_migrate():
	# The role must exist before the app's DocTypes / Page (which mention it) are synced
	ensure_admin_role()


def after_install():
	setup_custom_fields()
	setup_default_settings()
	setup_permissions()
	setup_admin_role()
	frappe.db.commit()


def after_migrate():
	setup_custom_fields()
	enable_new_setting_defaults()
	setup_admin_role_permissions()


def enable_new_setting_defaults():
	"""Switch on settings added in later versions (only the first time they appear)."""
	stored = frappe.db.sql(
		"select 1 from `tabSingles` where doctype=%s and field=%s",
		("Project Chat Settings", "bell_for_every_message"),
	)
	if not stored:
		frappe.db.set_single_value("Project Chat Settings", "bell_for_every_message", 1)


def setup_custom_fields():
	"""Adds a 'Chat' tab with the live chat box at the end of the Project form."""
	meta = frappe.get_meta("Project")
	fieldnames = [df.fieldname for df in meta.fields if df.fieldname not in CHAT_FIELDS]
	last = fieldnames[-1] if fieldnames else None

	create_custom_fields(
		{
			"Project": [
				{
					"fieldname": "pc_chat_tab",
					"fieldtype": "Tab Break",
					"label": "Chat",
					"insert_after": last,
				},
				{
					"fieldname": "pc_chat_html",
					"fieldtype": "HTML",
					"label": "Project Chat",
					"insert_after": "pc_chat_tab",
				},
			]
		},
		ignore_validate=True,
		update=True,
	)


def setup_default_settings():
	settings = frappe.get_single("Project Chat Settings")
	settings.auto_add_assignee_to_project = 1
	settings.notify_on_new_message = 0
	settings.bell_for_every_message = 1
	settings.save(ignore_permissions=True)


def setup_permissions():
	"""Projects User needs Level 1 read on Project to see the Users table."""
	try:
		from frappe.permissions import add_permission

		add_permission("Project", "Projects User", 1)
	except Exception:
		frappe.log_error(title="Project Chat: could not add Level 1 permission")


# ---------------------------------------------------------------------------
# "Project Chat Admin" role
# ---------------------------------------------------------------------------
def ensure_admin_role():
	if not frappe.db.exists("Role", CHAT_ADMIN_ROLE):
		frappe.get_doc(
			{"doctype": "Role", "role_name": CHAT_ADMIN_ROLE, "desk_access": 1}
		).insert(ignore_permissions=True)


def setup_admin_role():
	"""Create the role, give it rights on Project / Task and list it in Admin Roles."""
	ensure_admin_role()
	setup_admin_role_permissions()
	settings = frappe.get_single("Project Chat Settings")
	if not settings.get("admin_roles"):
		settings.append("admin_roles", {"role": CHAT_ADMIN_ROLE})
		settings.save(ignore_permissions=True)


def setup_admin_role_permissions():
	"""Chat Admins must be allowed to open / edit every Project and Task (only added once)."""
	try:
		from frappe.permissions import add_permission, update_permission_property

		ensure_admin_role()
		for doctype in ("Project", "Task"):
			if frappe.db.exists(
				"Custom DocPerm", {"parent": doctype, "role": CHAT_ADMIN_ROLE, "permlevel": 0}
			):
				continue
			add_permission(doctype, CHAT_ADMIN_ROLE, 0)
			for ptype in ADMIN_RIGHTS:
				update_permission_property(doctype, CHAT_ADMIN_ROLE, 0, ptype, 1, validate=False)

		# Project "Users" table is permission level 1
		if not frappe.db.exists(
			"Custom DocPerm", {"parent": "Project", "role": CHAT_ADMIN_ROLE, "permlevel": 1}
		):
			add_permission("Project", CHAT_ADMIN_ROLE, 1)
			update_permission_property("Project", CHAT_ADMIN_ROLE, 1, "write", 1, validate=False)
	except Exception:
		frappe.log_error(title="Project Chat: could not set Project Chat Admin permissions")
