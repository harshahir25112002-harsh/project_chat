from project_chat.install import setup_admin_role


def execute():
	"""Create the "Project Chat Admin" role, give it rights and list it in Admin Roles."""
	setup_admin_role()
