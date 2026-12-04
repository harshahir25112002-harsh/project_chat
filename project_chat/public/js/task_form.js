frappe.ui.form.on("Task", {
	setup(frm) {
		// "Completed By" lists only the members of the task's project
		frm.set_query("completed_by", () => {
			if (!frm.doc.project) return {};
			return {
				query: "project_chat.api.project_member_query",
				filters: { project: frm.doc.project },
			};
		});
	},

	refresh(frm) {
		const access = !!(frm.doc.__onload && frm.doc.__onload.pc_chat_access);
		if (!frm.is_new() && frm.doc.project && access) {
			frm.add_custom_button(__("Project Chat"), () => frappe.set_route("project-chat", frm.doc.project));
		}
	},

	project(frm) {
		// A different project has different members
		if (frm.doc.completed_by) frm.set_value("completed_by", null);
	},
});
