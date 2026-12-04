from frappe.utils import cint

from project_chat.permissions import get_settings


def boot_session(bootinfo):
	bootinfo.project_chat = {"notify": cint(get_settings().get("notify_on_new_message", 0))}
