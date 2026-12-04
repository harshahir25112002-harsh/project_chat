/* Project Chat — client bundle (loaded on every Desk page) */
frappe.provide("project_chat");

(function () {
	const PC = project_chat;
	PC.views = PC.views || new Set();
	PC.apps = PC.apps || new Set();

	const ME = () => frappe.session.user;

	// ------------------------------------------------------------------ icons
	const svg = (p, s = 18) =>
		`<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
	const ICON = {
		send: svg('<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4 20-7z"/>'),
		attach: svg('<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>'),
		back: svg('<path d="m15 18-6-6 6-6"/>', 20),
		check: svg('<path d="M20 6 9 17l-5-5"/>', 14),
		dbl: svg('<path d="M17 6 6.5 17 2 12.5"/><path d="M22 6 11.5 17l-1.5-1.5"/>', 15),
		clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 13),
		trash: svg('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/>', 15),
		chat: svg('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>', 28),
		chat_sm: svg('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>', 20),
		search: svg('<circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35"/>', 15),
		file: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>', 20),
		down: svg('<path d="m6 9 6 6 6-6"/>', 14),
		alert: svg('<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>', 16),
		alert_lg: svg('<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>', 28),
		lock: svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', 13),
		lock_lg: svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', 28),
		external: svg('<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>', 14),
	};

	// ---------------------------------------------------------------- helpers
	const PALETTE = ["#4f7cff", "#e5604f", "#21a36b", "#a259d9", "#e8930c", "#139fb5", "#d94f8f", "#5f6b7a"];
	const hash = (s) => {
		let h = 0;
		for (const c of String(s || "")) h = (h * 31 + c.charCodeAt(0)) | 0;
		return Math.abs(h);
	};
	const colorFor = (s) => PALETTE[hash(s) % PALETTE.length];
	const esc = (s) => frappe.utils.escape_html(s == null ? "" : String(s));
	const initials = (name) => {
		const parts = String(name || "?").trim().split(/\s+/);
		return ((parts[0] || "?")[0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
	};
	function avatar(name, image, size = "md", square = false) {
		const cls = `pc-av pc-av-${size}${square ? " pc-av-sq" : ""}`;
		if (image) return `<span class="${cls}"><img src="${esc(image)}" alt=""></span>`;
		return `<span class="${cls}" style="background:${colorFor(name)}">${esc(initials(name))}</span>`;
	}

	const DT_RE = /(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?/;
	function parseRaw(str) {
		const m = String(str || "").match(DT_RE);
		if (!m) return new Date(str);
		const msec = m[7] ? +(m[7] + "00").slice(0, 3) : 0;
		return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], msec);
	}
	const ms = (str) => parseRaw(str).getTime();
	function toLocal(str) {
		let s = str;
		try {
			if (frappe.datetime.convert_to_user_tz) s = frappe.datetime.convert_to_user_tz(str) || str;
		} catch (e) {
			s = str;
		}
		return parseRaw(s);
	}
	const msgDate = (m) => m._date || (m._date = toLocal(m.creation));
	const sameDay = (a, b) => a.toDateString() === b.toDateString();
	const yesterday = () => {
		const d = new Date();
		d.setDate(d.getDate() - 1);
		return d;
	};
	const timeStr = (d) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
	const fullStamp = (d) => d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
	function dayLabel(d) {
		const now = new Date();
		if (sameDay(d, now)) return __("Today");
		if (sameDay(d, yesterday())) return __("Yesterday");
		if ((now - d) / 86400000 < 7) return d.toLocaleDateString([], { weekday: "long" });
		return d.toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" });
	}
	function listTime(d) {
		const now = new Date();
		if (sameDay(d, now)) return timeStr(d);
		if (sameDay(d, yesterday())) return __("Yesterday");
		if ((now - d) / 86400000 < 7) return d.toLocaleDateString([], { weekday: "short" });
		return d.toLocaleDateString([], { day: "2-digit", month: "short" });
	}
	function fmtText(t) {
		return esc(t).replace(
			/(https?:\/\/[^\s<]+)/g,
			(u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`
		);
	}

	PC.call = function (method, args = {}) {
		return new Promise((resolve, reject) => {
			frappe.call({
				method: `project_chat.api.${method}`,
				args,
				freeze: false,
				callback: (r) => resolve(r.message),
				error: (e) => reject(e),
			});
		});
	};

	// =================================================================
	// ChatView — one project conversation (used in page + Project form)
	// =================================================================
	class ChatView {
		constructor({ parent, embedded = false, on_back = null }) {
			this.embedded = embedded;
			this.on_back = on_back;
			this.$el = $(`<div class="pc-chat${embedded ? " pc-embedded" : ""}"></div>`).appendTo(parent);
			this.reset();
			PC.views.add(this);
			this.renderPlaceholder();

			this._onFocus = () => this.markRead();
			window.addEventListener("focus", this._onFocus);
			document.addEventListener("visibilitychange", this._onFocus);
			this._poll = setInterval(() => this.poll(), 10000);
		}

		reset() {
			this.project = null;
			this.info = null;
			this.messages = [];
			this.members = [];
			this.reads = {};
			this.typing = {};
			this.can_send = false;
			this.has_more = false;
			this.loading = false;
			this.first_unread = null;
			this._stickBottom = true;
			this.$msgs = null;
			this.$input = null;
		}

		destroy() {
			clearInterval(this._poll);
			window.removeEventListener("focus", this._onFocus);
			document.removeEventListener("visibilitychange", this._onFocus);
			PC.views.delete(this);
			this.$el.remove();
		}

		isVisible() {
			return !!this.project && !document.hidden && this.$el.is(":visible");
		}

		renderState(icon, title, text) {
			this.$el.html(`
				<div class="pc-state">
					<div class="pc-state-icon">${icon}</div>
					<div class="pc-state-title">${esc(title)}</div>
					${text ? `<div class="pc-state-text">${esc(text)}</div>` : ""}
				</div>`);
		}

		renderPlaceholder() {
			this.reset();
			this.renderState(ICON.chat, __("Your project chats"), __("Select a project on the left to start chatting with your team."));
		}

		// ------------------------------------------------------------- load
		async load(project) {
			const draft = this.project === project && this.$input ? this.$input.val() : "";
			this.reset();
			this.project = project;
			this.$el.html(`<div class="pc-state"><div class="pc-spinner"></div></div>`);

			let res;
			try {
				res = await PC.call("get_messages", { project });
			} catch (e) {
				if (this.project === project)
					this.renderState(ICON.alert_lg, __("Could not load chat"), __("Please refresh the page and try again."));
				return;
			}
			if (this.project !== project) return; // user switched meanwhile

			if (!res || res.no_access) {
				this.renderState(
					ICON.lock_lg,
					__("Private project chat"),
					__("Only users added to this project's Users table can see this chat.")
				);
				return;
			}

			this.info = res.project || { name: project };
			this.members = res.members || [];
			this.reads = res.reads || {};
			this.can_send = !!res.can_send;
			this.has_more = !!res.has_more;
			this.messages = res.messages || [];

			const myRead = this.reads[ME()];
			const fu = this.messages.find(
				(m) => m.sender !== ME() && m.message_type !== "System" && (!myRead || ms(m.creation) > ms(myRead))
			);
			this.first_unread = fu ? fu.name : null;

			this.renderShell();
			if (draft && this.$input) {
				this.$input.val(draft);
				this.autosize();
				this.updateSend();
			}
			this.renderMessages();
			this.scrollToFirstUnread();
			this.markRead();
		}

		// ------------------------------------------------------------ shell
		renderShell() {
			const p = this.info || {};
			const title = p.project_name || p.name || this.project;
			const n = this.members.length;
			const stack =
				this.members
					.slice(0, 4)
					.map((m) => avatar(m.full_name, m.image, "sm"))
					.join("") + (n > 4 ? `<span class="pc-av pc-av-sm pc-av-more">+${n - 4}</span>` : "");
			const statusCls = "pc-status-" + String(p.status || "").toLowerCase().replace(/\s+/g, "-");

			this.$el.html(`
				<div class="pc-header">
					${this.on_back ? `<button class="pc-icon-btn pc-back" title="${__("Back")}">${ICON.back}</button>` : ""}
					${avatar(title, null, "lg", true)}
					<div class="pc-head-text">
						<div class="pc-head-title" title="${esc(title)}">${esc(title)}</div>
						<div class="pc-head-sub">
							${p.status ? `<span class="pc-status ${statusCls}">${esc(__(p.status))}</span>` : ""}
							<span>${n} ${n === 1 ? __("member") : __("members")}</span>
							${p.percent_complete != null ? `<span class="pc-dot-sep">${Math.round(p.percent_complete)}% ${__("complete")}</span>` : ""}
						</div>
					</div>
					<div class="pc-stack" title="${esc(this.members.map((m) => m.full_name).join(", "))}">${stack}</div>
					<div class="pc-head-actions">
						${
							this.embedded
								? `<button class="btn btn-default btn-sm pc-open-full">${ICON.external}<span>${__("Full screen")}</span></button>`
								: `<button class="btn btn-default btn-sm pc-open-tasks">${__("Tasks")}</button>
								   <button class="btn btn-default btn-sm pc-open-project">${ICON.external}<span>${__("Project")}</span></button>`
						}
					</div>
				</div>
				<div class="pc-messages"></div>
				<button class="pc-new-pill">${ICON.down}<span>${__("New messages")}</span></button>
				<div class="pc-typing"></div>
				${
					this.can_send
						? `<div class="pc-composer">
								<button class="pc-icon-btn pc-attach" title="${__("Attach a file")}">${ICON.attach}</button>
								<textarea class="pc-input" rows="1" placeholder="${__("Type a message…")}"></textarea>
								<button class="pc-send" title="${__("Send")}" disabled>${ICON.send}</button>
						   </div>
						   <div class="pc-hint">${__("Enter to send · Shift + Enter for a new line")}</div>`
						: `<div class="pc-readonly">${ICON.lock}<span>${__("View only: you are not a member of this project, so you can read but not send messages.")}</span></div>`
				}
			`);

			this.$msgs = this.$el.find(".pc-messages");
			this.$input = this.$el.find(".pc-input");
			this.$send = this.$el.find(".pc-send");
			this.$pill = this.$el.find(".pc-new-pill");
			this.bindShell();
		}

		bindShell() {
			const project = this.project;
			this.$el.find(".pc-back").on("click", () => this.on_back && this.on_back());
			this.$el.find(".pc-open-full").on("click", () => frappe.set_route("project-chat", project));
			this.$el.find(".pc-open-project").on("click", () => frappe.set_route("Form", "Project", project));
			this.$el.find(".pc-open-tasks").on("click", () => frappe.set_route("List", "Task", { project }));
			this.$el.find(".pc-stack").on("click", () => this.showMembers());
			this.$pill.on("click", () => this.scrollBottom(true));

			this.$msgs.on("scroll", () => {
				this._stickBottom = this.nearBottom();
				if (this.$msgs[0].scrollTop < 80) this.loadOlder();
				if (this._stickBottom) {
					this.$pill.removeClass("show");
					this.markRead();
				}
			});
			this.$msgs.on("click", ".pc-del", (e) =>
				this.deleteMessage($(e.currentTarget).closest(".pc-row").attr("data-name"))
			);
			this.$msgs.on("click", ".pc-retry", (e) =>
				this.retry($(e.currentTarget).closest(".pc-row").attr("data-name"))
			);

			if (!this.can_send) return;
			this.$input.on("input", () => this.onInput());
			this.$input.on("keydown", (e) => {
				if (e.key === "Enter" && !e.shiftKey && !e.originalEvent.isComposing) {
					e.preventDefault();
					this.send();
				}
			});
			this.$send.on("click", () => this.send());
			this.$el.find(".pc-attach").on("click", () => this.attach());
			if (!this.embedded) setTimeout(() => this.$input && this.$input.trigger("focus"), 60);
		}

		// --------------------------------------------------------- messages
		renderMessages() {
			if (!this.$msgs) return;
			if (!this.messages.length) {
				this.$msgs.html(`
					<div class="pc-state pc-state-inline">
						<div class="pc-state-icon">${ICON.chat}</div>
						<div class="pc-state-title">${__("No messages yet")}</div>
						<div class="pc-state-text">${__("Start the conversation. Only members of this project can see it.")}</div>
					</div>`);
				return;
			}

			const title = (this.info && (this.info.project_name || this.info.name)) || this.project;
			let html = this.has_more
				? `<div class="pc-load-more">${this.loading ? '<div class="pc-spinner pc-spinner-sm"></div>' : ""}</div>`
				: `<div class="pc-start">${ICON.lock}<span>${__("Messages in {0} are visible only to its members.", [
						`<b>${esc(title)}</b>`,
				  ])}</span></div>`;

			let prevDay = null;
			let prev = null;
			for (const m of this.messages) {
				const d = msgDate(m);
				const day = d.toDateString();
				if (day !== prevDay) {
					html += `<div class="pc-day"><span>${esc(dayLabel(d))}</span></div>`;
					prevDay = day;
					prev = null;
				}
				if (m.name === this.first_unread) {
					html += `<div class="pc-unread-divider"><span>${__("Unread messages")}</span></div>`;
					prev = null;
				}
				if (m.message_type === "System") {
					html += `<div class="pc-system"><span>${esc(m.message)}<em>${esc(timeStr(d))}</em></span></div>`;
					prev = null;
					continue;
				}
				const grouped = !!prev && prev.sender === m.sender && d - msgDate(prev) < 5 * 60 * 1000;
				html += this.bubble(m, d, grouped);
				prev = m;
			}

			this.$msgs.html(html);
			const self = this;
			this.$msgs.find("img").on("load", function () {
				if (self._stickBottom) self.scrollBottom();
			});
		}

		bubble(m, d, grouped) {
			const mine = m.sender === ME();
			const member = this.members.find((x) => x.user === m.sender);
			const name = m.sender_name || (member && member.full_name) || m.sender;

			let att = "";
			if (m.attachment) {
				const url = esc(m.attachment);
				const fname = m.attachment_name || String(m.attachment).split("/").pop();
				att = m.is_image
					? `<a class="pc-img" href="${url}" target="_blank" rel="noopener"><img src="${url}" alt="${esc(fname)}"></a>`
					: `<a class="pc-file" href="${url}" target="_blank" rel="noopener">${ICON.file}<span>${esc(fname)}</span></a>`;
			}

			const cls = ["pc-row", mine ? "mine" : "", grouped ? "grouped" : "", m.failed ? "failed" : ""].join(" ");
			return `
				<div class="${cls}" data-name="${esc(m.name)}">
					${mine ? "" : `<div class="pc-av-slot">${grouped ? "" : avatar(name, member && member.image, "sm")}</div>`}
					${mine && !m.pending && !m.failed ? `<button class="pc-del" title="${__("Delete for everyone")}">${ICON.trash}</button>` : ""}
					${m.failed ? `<button class="pc-retry" title="${__("Not sent — click to retry")}">${ICON.alert}</button>` : ""}
					<div class="pc-bubble" title="${esc(fullStamp(d))}">
						${!mine && !grouped ? `<div class="pc-sender" style="color:${colorFor(name)}">${esc(name)}</div>` : ""}
						${att}
						${m.message ? `<div class="pc-text">${fmtText(m.message)}</div>` : ""}
						<div class="pc-meta"><span>${esc(timeStr(d))}</span>${mine ? this.ticks(m) : ""}</div>
					</div>
				</div>`;
		}

		ticks(m) {
			if (m.failed) return `<span class="pc-tick pc-tick-failed">${__("Not sent")}</span>`;
			if (m.pending) return `<span class="pc-tick" title="${__("Sending…")}">${ICON.clock}</span>`;
			const others = this.members.filter((x) => x.user !== ME());
			const t = ms(m.creation);
			const seen = others.filter((x) => this.reads[x.user] && ms(this.reads[x.user]) >= t);
			if (others.length && seen.length === others.length)
				return `<span class="pc-tick seen" title="${__("Seen by everyone")}">${ICON.dbl}</span>`;
			if (seen.length)
				return `<span class="pc-tick" title="${esc(__("Seen by {0}", [seen.map((s) => s.full_name).join(", ")]))}">${ICON.dbl}</span>`;
			return `<span class="pc-tick" title="${__("Sent")}">${ICON.check}</span>`;
		}

		// ----------------------------------------------------------- scroll
		nearBottom() {
			const el = this.$msgs && this.$msgs[0];
			if (!el) return false;
			return el.scrollHeight - el.scrollTop - el.clientHeight < 120;
		}

		scrollBottom(smooth = false) {
			const el = this.$msgs && this.$msgs[0];
			if (!el) return;
			el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
			this._stickBottom = true;
			this.$pill && this.$pill.removeClass("show");
			this.markRead();
		}

		scrollToFirstUnread() {
			const $d = this.$msgs && this.$msgs.find(".pc-unread-divider");
			if ($d && $d.length) {
				this.$msgs[0].scrollTop = Math.max(0, $d[0].offsetTop - 80);
				this._stickBottom = this.nearBottom();
			} else {
				this.scrollBottom();
			}
		}

		async loadOlder() {
			if (this.loading || !this.has_more || !this.messages.length) return;
			this.loading = true;
			const project = this.project;
			const el = this.$msgs[0];
			const oldHeight = el.scrollHeight;
			const oldTop = el.scrollTop;
			this.$msgs.find(".pc-load-more").html('<div class="pc-spinner pc-spinner-sm"></div>');
			try {
				const res = await PC.call("get_messages", { project, before: this.messages[0].creation });
				if (project !== this.project || !res || res.no_access) return;
				const known = new Set(this.messages.map((m) => m.name));
				this.has_more = !!res.has_more;
				this.messages = (res.messages || []).filter((m) => !known.has(m.name)).concat(this.messages);
				this.loading = false;
				this.renderMessages();
				el.scrollTop = el.scrollHeight - oldHeight + oldTop;
			} catch (e) {
				// ignore
			} finally {
				this.loading = false;
			}
		}

		// ------------------------------------------------------------- read
		markRead() {
			if (!this.project || !this.can_send || !this.isVisible() || !this.nearBottom()) return;
			const last = [...this.messages].reverse().find((m) => !m.pending && !m.failed);
			if (!last) return;
			const mine = this.reads[ME()];
			if (mine && ms(mine) >= ms(last.creation)) return;
			this.reads[ME()] = last.creation;
			clearTimeout(this._readTimer);
			const project = this.project;
			this._readTimer = setTimeout(() => PC.call("mark_read", { project }).catch(() => {}), 500);
			PC.apps.forEach((a) => a.clearUnread(project));
		}

		// ------------------------------------------------------------- send
		autosize() {
			const el = this.$input && this.$input[0];
			if (!el) return;
			el.style.height = "auto";
			el.style.height = Math.min(el.scrollHeight, 140) + "px";
		}

		updateSend() {
			this.$send && this.$send.prop("disabled", !(this.$input.val() || "").trim());
		}

		onInput() {
			this.autosize();
			this.updateSend();
			const now = Date.now();
			if ((this.$input.val() || "").trim() && now - (this._lastTyping || 0) > 3000) {
				this._lastTyping = now;
				PC.call("typing", { project: this.project }).catch(() => {});
			}
		}

		send() {
			const text = (this.$input.val() || "").trim();
			if (!text || !this.can_send) return;
			this.$input.val("");
			this.autosize();
			this.updateSend();
			this._lastTyping = 0;
			this.postMessage({ message: text });
		}

		attach() {
			const project = this.project;
			new frappe.ui.FileUploader({
				allow_multiple: false,
				make_attachments_public: false,
				on_success: (file) => {
					if (this.project !== project || !file) return;
					const text = (this.$input.val() || "").trim();
					this.$input.val("");
					this.autosize();
					this.updateSend();
					this.postMessage({ message: text, attachment: file.file_url, attachment_name: file.file_name });
				},
			});
		}

		async postMessage({ message = "", attachment = null, attachment_name = null }) {
			const project = this.project;
			const client_id = `c${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
			const tmp = {
				name: client_id,
				client_id,
				pending: true,
				project,
				sender: ME(),
				sender_name: frappe.session.user_fullname || ME(),
				message,
				attachment,
				attachment_name,
				is_image: !!attachment && /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(attachment),
				message_type: "Text",
				creation: null,
				_date: new Date(),
			};
			this.messages.push(tmp);
			this.first_unread = null;
			this.renderMessages();
			this.scrollBottom();

			try {
				const saved = await PC.call("send_message", { project, message, attachment, client_id });
				if (saved) this.replaceTemp(client_id, saved);
			} catch (e) {
				tmp.pending = false;
				tmp.failed = true;
				if (this.project === project) this.renderMessages();
			}
		}

		replaceTemp(client_id, msg) {
			if (this.project !== msg.project) return;
			const idx = this.messages.findIndex((m) => m.client_id === client_id && (m.pending || m.failed));
			const exists = this.messages.some((m) => m.name === msg.name);
			if (exists) {
				if (idx > -1) this.messages.splice(idx, 1);
			} else if (idx > -1) {
				this.messages[idx] = msg;
			} else {
				this.messages.push(msg);
			}
			this.renderMessages();
			if (this._stickBottom) this.scrollBottom();
		}

		retry(name) {
			const m = this.messages.find((x) => x.name === name && x.failed);
			if (!m) return;
			this.messages = this.messages.filter((x) => x !== m);
			this.postMessage({ message: m.message, attachment: m.attachment, attachment_name: m.attachment_name });
		}

		deleteMessage(name) {
			if (!name) return;
			frappe.confirm(__("Delete this message for everyone?"), () => {
				PC.call("delete_message", { name }).then(() => {
					this.messages = this.messages.filter((m) => m.name !== name);
					this.renderMessages();
				});
			});
		}

		showMembers() {
			const rows = this.members
				.map(
					(m) => `<div class="pc-member-row">${avatar(m.full_name, m.image, "md")}
						<div><div class="pc-member-name">${esc(m.full_name)}${m.user === ME() ? ` <span class="text-muted">(${__("you")})</span>` : ""}</div>
						<div class="text-muted small">${esc(m.user)}</div></div></div>`
				)
				.join("");
			frappe.msgprint({
				title: __("Chat members ({0})", [this.members.length]),
				message: `<div class="pc-member-list">${rows || __("No members")}</div>
					<div class="text-muted small" style="margin-top:12px">${__("Members come from the Users table on the Project.")}</div>`,
			});
		}

		// ----------------------------------------------------------- typing
		showTyping(d) {
			if (d.user === ME()) return;
			this.typing[d.user] = { name: d.full_name || d.user, until: Date.now() + 4500 };
			this.renderTyping();
			clearTimeout(this._typingTimer);
			this._typingTimer = setTimeout(() => this.renderTyping(), 4600);
		}

		renderTyping() {
			const now = Date.now();
			const names = Object.values(this.typing)
				.filter((t) => t.until > now)
				.map((t) => String(t.name).split(" ")[0]);
			const $t = this.$el.find(".pc-typing");
			if (!names.length) {
				$t.removeClass("active").empty();
				return;
			}
			const text =
				names.length === 1
					? __("{0} is typing", [names[0]])
					: names.length === 2
					? __("{0} and {1} are typing", names)
					: __("Several people are typing");
			$t.addClass("active").html(
				`<span class="pc-dots"><span></span><span></span><span></span></span><span>${esc(text)}</span>`
			);
		}

		// ----------------------------------------------------------- events
		onEvent(event, data) {
			if (!this.project || !data || data.project !== this.project || !this.$msgs) return;
			if (event === "pc_message") this.onMessage(data);
			else if (event === "pc_deleted") {
				this.messages = this.messages.filter((m) => m.name !== data.name);
				this.renderMessages();
			} else if (event === "pc_read") {
				this.reads[data.user] = data.last_read_on;
				const top = this.$msgs[0].scrollTop;
				this.renderMessages();
				this.$msgs[0].scrollTop = top;
			} else if (event === "pc_typing") this.showTyping(data);
			else if (event === "pc_members") this.load(this.project);
		}

		onMessage(m) {
			if (m.sender === ME() && m.client_id) {
				const pending = this.messages.find((x) => x.client_id === m.client_id && (x.pending || x.failed));
				if (pending) return this.replaceTemp(m.client_id, m);
			}
			if (this.messages.some((x) => x.name === m.name)) return;

			const stick = this.nearBottom();
			this.messages.push(m);
			if (this.typing[m.sender]) {
				delete this.typing[m.sender];
				this.renderTyping();
			}
			this.renderMessages();
			if (stick || m.sender === ME()) this.scrollBottom();
			else this.$pill.addClass("show");
			this.markRead();
		}

		async poll() {
			// Fallback when the realtime (socket.io) connection is down
			if (!this.project || !this.$msgs || !this.isVisible() || this.loading) return;
			// Members get live pushes; Administrator (view-only) and offline sockets poll instead
			const sock = frappe.realtime && frappe.realtime.socket;
			if (sock && sock.connected && this.can_send) return;
			const last = [...this.messages].reverse().find((m) => !m.pending && !m.failed);
			try {
				const res = await PC.call("get_messages", { project: this.project, after: last ? last.creation : null });
				if (!res || res.no_access) return;
				(res.messages || []).forEach((m) => this.onMessage(m));
				if (res.reads) {
					this.reads = res.reads;
					this.renderMessages();
				}
			} catch (e) {
				// ignore
			}
		}
	}

	// =================================================================
	// ChatApp — full page: project list + conversation
	// =================================================================
	class ChatApp {
		constructor({ parent }) {
			this.$el = $(`
				<div class="pc-app">
					<aside class="pc-sidebar">
						<div class="pc-side-head">
							<div class="pc-side-title">${ICON.chat_sm}<span>${__("Project Chats")}</span></div>
						</div>
						<label class="pc-search">${ICON.search}<input type="text" placeholder="${__("Search projects…")}"></label>
						<div class="pc-conv-list"></div>
					</aside>
					<section class="pc-main"></section>
				</div>`).appendTo(parent);

			this.convs = [];
			this.active = null;
			this.filter = "";
			this.$list = this.$el.find(".pc-conv-list");
			this.view = new ChatView({ parent: this.$el.find(".pc-main"), on_back: () => this.showList() });

			this.$el.find(".pc-search input").on("input", (e) => {
				this.filter = (e.target.value || "").toLowerCase().trim();
				this.renderList();
			});
			this.$el.on("click", ".pc-conv", (e) => this.open($(e.currentTarget).attr("data-project"), true));
			this.$el.one("click", askNotificationPermission);
			PC.apps.add(this);
		}

		async refresh(project) {
			await this.loadConvs();
			if (project) this.open(project);
			else if (!this.active && this.convs.length && window.innerWidth >= 768) this.open(this.convs[0].name);
		}

		async loadConvs() {
			if (!this.convs.length) this.$list.html('<div class="pc-state pc-state-inline"><div class="pc-spinner"></div></div>');
			try {
				this.convs = (await PC.call("get_conversations")) || [];
			} catch (e) {
				this.convs = [];
			}
			this.renderList();
		}

		open(project, fromClick = false) {
			if (!project) return;
			this.$el.addClass("pc-show-main");
			if (fromClick) {
				const base = window.location.pathname.split("/project-chat")[0];
				history.replaceState(null, "", `${base}/project-chat/${encodeURIComponent(project)}`);
			}
			if (this.active === project && this.view.project === project) return;
			this.active = project;
			this.clearUnread(project);
			this.view.load(project);
		}

		showList() {
			this.$el.removeClass("pc-show-main");
		}

		clearUnread(project) {
			const c = this.convs.find((x) => x.name === project);
			if (c && c.unread) {
				c.unread = 0;
				this.renderList();
			} else {
				this.renderList();
			}
		}

		preview(c) {
			if (c._typing_until && c._typing_until > Date.now())
				return `<span class="pc-typing-text">${__("typing…")}</span>`;
			const m = c.last_message;
			if (!m) return `<span class="pc-muted">${__("No messages yet")}</span>`;
			if (m.message_type === "System") return `<span class="pc-muted">${esc(m.message)}</span>`;
			const who = m.sender === ME() ? __("You") : String(m.sender_name || "").split(" ")[0];
			const body = m.message
				? m.message
				: m.is_image
				? "📷 " + __("Photo")
				: "📎 " + (m.attachment_name || __("File"));
			return `<b class="pc-who">${esc(who)}:</b> ${esc(String(body).replace(/\s+/g, " "))}`;
		}

		renderList() {
			if (!this.convs.length) {
				this.$list.html(`
					<div class="pc-state pc-state-inline">
						<div class="pc-state-icon">${ICON.chat}</div>
						<div class="pc-state-title">${__("No project chats yet")}</div>
						<div class="pc-state-text">${__("You'll see a chat here as soon as you're added to a project.")}</div>
					</div>`);
				return;
			}
			const f = this.filter;
			const items = this.convs.filter(
				(c) => !f || String(c.project_name || "").toLowerCase().includes(f) || c.name.toLowerCase().includes(f)
			);
			if (!items.length) {
				this.$list.html(`<div class="pc-list-empty">${__("No projects match your search")}</div>`);
				return;
			}
			this.$list.html(
				items
					.map((c) => {
						const title = c.project_name || c.name;
						const t = c.last_message ? listTime(msgDate(c.last_message)) : "";
						return `
						<div class="pc-conv${c.name === this.active ? " active" : ""}" data-project="${esc(c.name)}">
							${avatar(title, null, "md", true)}
							<div class="pc-conv-body">
								<div class="pc-conv-top">
									<span class="pc-conv-name" title="${esc(title)}">${esc(title)}</span>
									${c.member === false ? `<span class="pc-tag">${__("View only")}</span>` : ""}
									<span class="pc-conv-time${c.unread ? " unread" : ""}">${esc(t)}</span>
								</div>
								<div class="pc-conv-bottom">
									<span class="pc-conv-preview">${this.preview(c)}</span>
									${c.unread ? `<span class="pc-badge">${c.unread > 99 ? "99+" : c.unread}</span>` : ""}
								</div>
							</div>
						</div>`;
					})
					.join("")
			);
		}

		onEvent(event, data) {
			if (!data) return;
			const c = this.convs.find((x) => x.name === data.project);
			if (event === "pc_members") return this.loadConvs();
			if (!c) {
				if (event === "pc_message") this.loadConvs();
				return;
			}
			if (event === "pc_message") {
				c.last_message = data;
				c.activity = data.creation;
				c._typing_until = 0;
				const viewing = this.active === data.project && this.view.isVisible() && this.view.nearBottom();
				if (data.sender !== ME() && data.message_type !== "System" && !viewing) c.unread = (c.unread || 0) + 1;
				this.convs.sort((a, b) => String(b.activity).localeCompare(String(a.activity)));
				this.renderList();
			} else if (event === "pc_typing") {
				c._typing_until = Date.now() + 4500;
				this.renderList();
				setTimeout(() => this.renderList(), 4600);
			} else if (event === "pc_read" && data.user === ME()) {
				c.unread = 0;
				this.renderList();
			} else if (event === "pc_deleted") {
				clearTimeout(this._reloadTimer);
				this._reloadTimer = setTimeout(() => this.loadConvs(), 400);
			}
		}
	}

	// =================================================================
	// Notifications + realtime wiring
	// =================================================================
	let askedPermission = false;
	function askNotificationPermission() {
		if (askedPermission || !("Notification" in window)) return;
		askedPermission = true;
		if (Notification.permission === "default") {
			try {
				Notification.requestPermission();
			} catch (e) {
				// ignore
			}
		}
	}

	function notify(m) {
		if (!m || m.sender === ME() || m.message_type === "System") return;
		const boot = (frappe.boot && frappe.boot.project_chat) || {};
		if (boot.notify === 0) return;
		const showing = [...PC.views].some((v) => v.project === m.project && v.isVisible());
		if (showing) return;

		const where = m.project_name || m.project;
		const text = m.message ? m.message.slice(0, 120) : m.is_image ? "📷 " + __("Photo") : "📎 " + __("Attachment");

		if (document.hidden && "Notification" in window && Notification.permission === "granted") {
			try {
				const n = new Notification(`${m.sender_name} · ${where}`, { body: text, tag: "pc-" + m.project });
				n.onclick = () => {
					window.focus();
					frappe.set_route("project-chat", m.project);
					n.close();
				};
				return;
			} catch (e) {
				// fall through to in-app alert
			}
		}

		const $alert = frappe.show_alert(
			{
				message: `<div class="pc-toast"><div><b>${esc(m.sender_name)}</b> <span class="text-muted">· ${esc(where)}</span></div><div class="pc-toast-text">${esc(text)}</div></div>`,
				indicator: "blue",
			},
			6
		);
		if ($alert && $alert.on) {
			$alert.css("cursor", "pointer").on("click", () => frappe.set_route("project-chat", m.project));
		}
	}

	function dispatch(event) {
		return (data) => {
			PC.views.forEach((v) => {
				try {
					v.onEvent(event, data);
				} catch (e) {
					console.error(e);
				}
			});
			PC.apps.forEach((a) => {
				try {
					a.onEvent(event, data);
				} catch (e) {
					console.error(e);
				}
			});
			if (event === "pc_message") notify(data);
		};
	}

	let bound = false;
	function bindRealtime() {
		if (bound || !frappe.realtime || !frappe.realtime.on) return;
		bound = true;
		["pc_message", "pc_deleted", "pc_read", "pc_typing", "pc_members"].forEach((ev) =>
			frappe.realtime.on(ev, dispatch(ev))
		);
	}
	$(document).on("app_ready", bindRealtime);
	if (frappe.realtime && frappe.realtime.socket) bindRealtime();

	PC.ChatView = ChatView;
	PC.ChatApp = ChatApp;
})();
