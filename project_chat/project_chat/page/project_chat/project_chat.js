frappe.pages["project-chat"].on_page_load = function (wrapper) {
	const page = frappe.ui.make_app_page({
		parent: wrapper,
		title: __("Project Chat"),
		single_column: true,
	});
	$(wrapper).addClass("pc-page");
	wrapper.pc_app = new project_chat.ChatApp({ parent: page.main });
};

frappe.pages["project-chat"].on_page_show = function (wrapper) {
	const route = frappe.get_route();
	const project = route[1] ? decodeURIComponent(route[1]) : null;
	wrapper.pc_app && wrapper.pc_app.refresh(project);
};
