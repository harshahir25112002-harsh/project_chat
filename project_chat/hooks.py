app_name = "project_chat"
app_title = "Project Chat"
app_publisher = "Your Company"
app_description = "Private project & task visibility with real-time project chat for ERPNext"
app_email = "you@example.com"
app_license = "mit"
app_logo_url = "/assets/project_chat/images/logo.svg"

required_apps = ["frappe", "erpnext"]

# ---------------------------------------------------------------------------
# Assets
# ---------------------------------------------------------------------------
app_include_js = "project_chat.bundle.js"
app_include_css = "project_chat.bundle.css"

doctype_js = {
	"Project": "public/js/project_form.js",
	"Task": "public/js/task_form.js",
}

add_to_apps_screen = [
	{
		"name": "project_chat",
		"logo": "/assets/project_chat/images/logo.svg",
		"title": "Project Chat",
		"route": "/app/project-chat",
		"has_permission": "project_chat.permissions.can_open_app",
	}
]

# ---------------------------------------------------------------------------
# Permissions: users see only their own projects & tasks
# ---------------------------------------------------------------------------
permission_query_conditions = {
	"Project": "project_chat.permissions.project_query",
	"Task": "project_chat.permissions.task_query",
	"Project Chat Message": "project_chat.permissions.chat_message_query",
}

has_permission = {
	"Project": "project_chat.permissions.project_has_permission",
	"Task": "project_chat.permissions.task_has_permission",
	"Project Chat Message": "project_chat.permissions.chat_message_has_permission",
}

# ---------------------------------------------------------------------------
# Document events
# ---------------------------------------------------------------------------
doc_events = {
	"Project": {
		"onload": "project_chat.events.project_onload",
		"validate": "project_chat.events.project_validate",
		"on_update": "project_chat.events.project_on_update",
	},
	"Task": {
		"onload": "project_chat.events.task_onload",
		"validate": "project_chat.events.task_validate",
		"on_update": "project_chat.events.task_on_update",
	},
	"ToDo": {
		"on_update": "project_chat.events.todo_on_update",
	},
	"File": {
		"on_update": "project_chat.events.project_file_changed",
		"after_delete": "project_chat.events.project_file_changed",
	},
}

# ---------------------------------------------------------------------------
# Install / boot
# ---------------------------------------------------------------------------
before_install = "project_chat.install.before_install"
after_install = "project_chat.install.after_install"
before_migrate = "project_chat.install.before_migrate"
after_migrate = "project_chat.install.after_migrate"

extend_bootinfo = "project_chat.boot.boot_session"
