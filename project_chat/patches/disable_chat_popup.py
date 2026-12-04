import frappe


def execute():
	"""New chat messages go to the notification bell; the corner pop-up is now off by default."""
	frappe.db.set_single_value("Project Chat Settings", "notify_on_new_message", 0)
