frappe.pages["project-chat"].on_page_load = function (wrapper) {
	const page = frappe.ui.make_app_page({
		parent: wrapper,
		title: __("Project Chat"),
		single_column: true,
	});
	$(wrapper).addClass("pc-page");
	wrapper.pc_app = new project_chat.ChatApp({ parent: page.main });

	// Opening another chat while this page is already open
	// (e.g. clicking a notification in the bell) must switch the conversation.
	if (frappe.router && frappe.router.on) {
		frappe.router.on("change", () => {
			const route = frappe.get_route();
			if (route[0] === "project-chat" && wrapper.pc_app) {
				wrapper.pc_app.refresh(route[1] ? decodeURIComponent(route[1]) : null);
			}
		});
	}
};

frappe.pages["project-chat"].on_page_show = function (wrapper) {
	const route = frappe.get_route();
	const project = route[1] ? decodeURIComponent(route[1]) : null;
	wrapper.pc_app && wrapper.pc_app.refresh(project);
};
