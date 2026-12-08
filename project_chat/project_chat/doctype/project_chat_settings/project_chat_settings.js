frappe.ui.form.on("Project Chat Settings", {
	sync_members_button(frm) {
		frappe.call({
			method: "project_chat.api.sync_all_assignees",
			freeze: true,
			freeze_message: __("Adding task assignees to their projects…"),
			callback(r) {
				const n = (r.message && r.message.added) || 0;
				frappe.msgprint(
					n
						? __("{0} user(s) were added to their projects.", [n])
						: __("Everything is already in sync. Nobody had to be added.")
				);
			},
		});
	},
});
