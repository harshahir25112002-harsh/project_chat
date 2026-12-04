frappe.ui.form.on("Task", {
	refresh(frm) {
		if (!frm.is_new() && frm.doc.project) {
			frm.add_custom_button(__("Project Chat"), () => frappe.set_route("project-chat", frm.doc.project));
		}
	},
});
