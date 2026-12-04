frappe.ui.form.on("Project", {
	refresh(frm) {
		// Chat tab + button only for project members (Users table) and Administrator
		const access = !frm.is_new() && !!(frm.doc.__onload && frm.doc.__onload.pc_chat_access);
		["pc_chat_html", "pc_chat_tab"].forEach((f) => {
			if (frm.get_field(f)) frm.toggle_display(f, access);
		});
		if (!access) return;

		frm.add_custom_button(__("Open Chat"), () => frappe.set_route("project-chat", frm.doc.name));

		const field = frm.fields_dict.pc_chat_html;
		if (!field || !window.project_chat || !project_chat.ChatView) return;

		const $wrapper = field.$wrapper;
		if (!frm.__pc_view || !$wrapper.find(".pc-chat").length) {
			if (frm.__pc_view) frm.__pc_view.destroy();
			$wrapper.empty();
			frm.__pc_view = new project_chat.ChatView({ parent: $wrapper, embedded: true });
		}
		if (frm.__pc_view.project !== frm.doc.name) {
			frm.__pc_view.load(frm.doc.name);
		}
	},
});
