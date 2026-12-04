import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields

CHAT_FIELDS = ("pc_chat_tab", "pc_chat_html")


def after_install():
	setup_custom_fields()
	setup_default_settings()
	setup_permissions()
	frappe.db.commit()


def after_migrate():
	setup_custom_fields()
	enable_new_setting_defaults()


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
	if not settings.full_access_roles:
		settings.full_access_roles = "System Manager\nProjects Manager"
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
