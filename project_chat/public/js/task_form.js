frappe.ui.form.on("Task", {
	refresh(frm) {
		const access = !!(frm.doc.__onload && frm.doc.__onload.pc_chat_access);
		if (!frm.is_new() && frm.doc.project && access) {
			frm.add_custom_button(__("Project Chat"), () => frappe.set_route("project-chat", frm.doc.project));
		}
	},
});
