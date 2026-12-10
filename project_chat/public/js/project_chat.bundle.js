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
		download: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>', 16),
		upload: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>', 36),
		external: svg('<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>', 14),
		tasks: svg('<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>', 14),
	};

	// ---------------------------------------------------------------- helpers
	// Open the normal Task LIST view (never Kanban / Gantt / Calendar) filtered to one project.
	// ERPNext reopens the last view used for Task (e.g. a Kanban board), so make List the
	// default Task view first, then go to /app/task/view/list?project=...
	async function openProjectTasks(project) {
		try {
			if (frappe.model && frappe.model.user_settings) {
				await frappe.model.user_settings.save("Task", "last_view", "List");
			}
		} catch (e) {
			// ignore
		}
		frappe.route_options = { project };
		frappe.set_route(["List", "Task", "List"]);
	}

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
		if (image)
			return `<span class="${cls} pc-av-img" data-initials="${esc(initials(name))}" data-color="${colorFor(
				name
			)}"><img src="${esc(image)}" alt="" loading="lazy" draggable="false"></span>`;
		return `<span class="${cls}" style="background:${colorFor(name)}">${esc(initials(name))}</span>`;
	}

	// Chat list order: projects with a logo first, then the rest; newest activity first in each group
	function sortConvs(list) {
		return list.sort(
			(a, b) => (b.image ? 1 : 0) - (a.image ? 1 : 0) || String(b.activity).localeCompare(String(a.activity))
		);
	}

	// Picture auto-fit (like a WhatsApp DP):
	//  * photos / square logos fill the whole circle
	//  * wide or tall logos are shown complete on a white circle (nothing cut off)
	//  * a picture that cannot be loaded falls back to the coloured initials
	document.addEventListener(
		"load",
		(e) => {
			const img = e.target;
			const box = img && img.tagName === "IMG" ? img.parentElement : null;
			if (!box || !box.classList.contains("pc-av-img")) return;
			const ratio = img.naturalWidth / (img.naturalHeight || 1);
			box.classList.toggle("pc-av-fit", ratio > 1.2 || ratio < 0.83);
		},
		true
	);
	document.addEventListener(
		"error",
		(e) => {
			const img = e.target;
			const box = img && img.tagName === "IMG" ? img.parentElement : null;
			if (!box || !box.classList.contains("pc-av-img")) return;
			box.classList.remove("pc-av-img", "pc-av-fit");
			box.style.background = box.getAttribute("data-color") || "";
			box.textContent = box.getAttribute("data-initials") || "";
		},
		true
	);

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
	// labels: [{ label: "@Full Name", me: bool }]
	function fmtText(t, labels = []) {
		let html = esc(t);
		const spans = [];
		[...labels]
			.sort((a, b) => b.label.length - a.label.length)
			.forEach((l) => {
				const needle = esc(l.label);
				if (!needle || !html.includes(needle)) return;
				const token = `\u0000${spans.length}\u0000`;
				spans.push(`<span class="pc-mention${l.me ? " me" : ""}">${needle}</span>`);
				html = html.split(needle).join(token);
			});
		html = html.replace(
			/(https?:\/\/[^\s<\u0000]+)/g,
			(u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`
		);
		return html.replace(/\u0000(\d+)\u0000/g, (_, i) => spans[+i]);
	}

	const ALL = "__all__";
	function mentionsMe(m) {
		const ids = m && m.mentions;
		if (!Array.isArray(ids) || !ids.length || m.sender === ME()) return false;
		if (ids.includes(ME())) return true;
		return ids.includes(ALL) && (!Array.isArray(m.members) || m.members.includes(ME()));
	}

	// ------------------------------------------------------------ files
	const IMG_EXT_RE = /^(png|jpe?g|jfif|pjpeg|pjp|gif|webp|avif|svg|bmp|ico)$/i;
	const VIDEO_EXT_RE = /^(mp4|webm|ogv|mov|m4v)$/i;
	const AUDIO_EXT_RE = /^(mp3|wav|ogg|m4a|aac)$/i;
	const FILE_TYPES = {
		pdf: ["PDF", "#e5484d"],
		xls: ["XLS", "#1f9d55"], xlsx: ["XLS", "#1f9d55"], xlsm: ["XLS", "#1f9d55"], csv: ["CSV", "#1f9d55"], ods: ["ODS", "#1f9d55"],
		doc: ["DOC", "#2f6fde"], docx: ["DOC", "#2f6fde"], odt: ["ODT", "#2f6fde"], rtf: ["RTF", "#2f6fde"],
		ppt: ["PPT", "#e8730c"], pptx: ["PPT", "#e8730c"], odp: ["ODP", "#e8730c"],
		txt: ["TXT", "#6b7785"], json: ["JSON", "#6b7785"], xml: ["XML", "#6b7785"],
		zip: ["ZIP", "#8a63d2"], rar: ["RAR", "#8a63d2"], "7z": ["7Z", "#8a63d2"], gz: ["GZ", "#8a63d2"],
		png: ["PNG", "#139fb5"], jpg: ["JPG", "#139fb5"], jpeg: ["JPG", "#139fb5"], jfif: ["JPG", "#139fb5"], gif: ["GIF", "#139fb5"], webp: ["IMG", "#139fb5"], svg: ["SVG", "#139fb5"],
		mp4: ["MP4", "#d94f8f"], mov: ["MOV", "#d94f8f"], webm: ["VID", "#d94f8f"],
		mp3: ["MP3", "#a259d9"], wav: ["WAV", "#a259d9"],
		dwg: ["DWG", "#5f6b7a"], dxf: ["DXF", "#5f6b7a"],
	};
	const extOf = (name) => {
		const n = String(name || "").split("?")[0];
		return n.includes(".") ? n.split(".").pop().toLowerCase() : "";
	};
	function fmtSize(bytes) {
		let b = Number(bytes) || 0;
		if (!b) return "";
		const units = ["B", "KB", "MB", "GB"];
		let i = 0;
		while (b >= 1024 && i < units.length - 1) {
			b /= 1024;
			i++;
		}
		return `${b.toFixed(i ? 1 : 0)} ${units[i]}`;
	}
	function fileBadge(ext) {
		const t = FILE_TYPES[ext] || [(ext || "FILE").slice(0, 4).toUpperCase(), "#5f6b7a"];
		return `<span class="pc-file-icon" style="background:${t[1]}">${esc(t[0])}</span>`;
	}
	function serverError(e) {
		try {
			const r = typeof e === "string" ? JSON.parse(e) : e;
			if (r && r._server_messages) {
				const msgs = JSON.parse(r._server_messages).map((m) => {
					try {
						return JSON.parse(m).message;
					} catch (x) {
						return m;
					}
				});
				return $("<div>").html(msgs.join(" ")).text();
			}
			if (r && r.exception) return String(r.exception).split(":").slice(1).join(":").trim() || r.exception;
		} catch (x) {
			// ignore
		}
		return __("Upload failed");
	}
	// Uploads one file to Frappe (private, Home/Attachments) with progress
	function uploadFile(file, onProgress) {
		return new Promise((resolve, reject) => {
			const xhr = new XMLHttpRequest();
			xhr.open("POST", "/api/method/upload_file", true);
			xhr.setRequestHeader("Accept", "application/json");
			xhr.setRequestHeader("X-Frappe-CSRF-Token", frappe.csrf_token);
			xhr.upload.onprogress = (e) => e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
			xhr.onload = () => {
				let r = null;
				try {
					r = JSON.parse(xhr.responseText);
				} catch (x) {
					// ignore
				}
				if (xhr.status === 200 && r && r.message && r.message.file_url) resolve(r.message);
				else if (xhr.status === 413) reject(__("File is too large"));
				else reject(serverError(r || xhr.responseText));
			};
			xhr.onerror = () => reject(__("Network error while uploading"));
			const fd = new FormData();
			fd.append("file", file, file.name);
			fd.append("is_private", 1);
			fd.append("folder", "Home/Attachments");
			xhr.send(fd);
		});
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
			this.bindDragDrop();
		}

		bindDragDrop() {
			const hasFiles = (e) => {
				const dt = e.originalEvent && e.originalEvent.dataTransfer;
				return dt && Array.from(dt.types || []).includes("Files");
			};
			let depth = 0;
			this.$el.on("dragenter", (e) => {
				if (!this.can_send || !hasFiles(e)) return;
				e.preventDefault();
				depth++;
				this.$el.addClass("pc-dragging");
			});
			this.$el.on("dragover", (e) => {
				if (!this.can_send || !hasFiles(e)) return;
				e.preventDefault();
			});
			this.$el.on("dragleave", (e) => {
				if (!this.can_send || !hasFiles(e)) return;
				depth = Math.max(0, depth - 1);
				if (!depth) this.$el.removeClass("pc-dragging");
			});
			this.$el.on("drop", (e) => {
				if (!this.can_send || !hasFiles(e)) return;
				e.preventDefault();
				depth = 0;
				this.$el.removeClass("pc-dragging");
				this.sendFiles(e.originalEvent.dataTransfer.files);
			});
		}

		reset() {
			this.project = null;
			this.info = null;
			this.messages = [];
			this.members = [];
			this.reads = {};
			this.typing = {};
			this.can_send = false;
			this.mention = null;
			this.is_admin = false;
			this.is_member = false;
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
			this.is_admin = !!res.is_admin;
			this.is_member = !!res.is_member;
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
					${avatar(title, p.image, "lg")}
					<div class="pc-head-text">
						<div class="pc-head-title" title="${esc(title)}">${esc(title)}</div>
						<div class="pc-head-sub">
							${this.is_admin && !this.is_member ? `<span class="pc-tag pc-tag-admin">${__("Admin")}</span>` : ""}
							${p.status ? `<span class="pc-status ${statusCls}">${esc(__(p.status))}</span>` : ""}
							<span>${n} ${n === 1 ? __("member") : __("members")}</span>
							${p.percent_complete != null ? `<span class="pc-dot-sep">${Math.round(p.percent_complete)}% ${__("complete")}</span>` : ""}
						</div>
					</div>
					<div class="pc-stack" title="${esc(this.members.map((m) => m.full_name).join(", "))}">${stack}</div>
					<div class="pc-head-actions">
						${
							`<button class="btn btn-default btn-sm pc-open-tasks" title="${__("Open the task list of this project")}">${ICON.tasks}<span>${__("Tasks")}</span><span class="pc-task-count"></span></button>`
						}
						${
							this.embedded
								? `<button class="btn btn-default btn-sm pc-open-full">${ICON.external}<span>${__("Full screen")}</span></button>`
								: `<button class="btn btn-default btn-sm pc-open-project">${ICON.external}<span>${__("Project")}</span></button>`
						}
					</div>
				</div>
				<div class="pc-messages"></div>
				<button class="pc-new-pill">${ICON.down}<span>${__("New messages")}</span></button>
				<div class="pc-typing"></div>
				${
					this.can_send
						? `<div class="pc-composer">
								<button class="pc-icon-btn pc-attach" title="${__("Attach files (PDF, Excel, Word, images…)")}">${ICON.attach}</button>
								<input type="file" class="pc-file-input" multiple hidden>
								<button class="pc-icon-btn pc-at" title="${__("Mention someone (@)")}">@</button>
								<div class="pc-mention-pop"></div>
								<textarea class="pc-input" rows="1" placeholder="${__("Type a message…")}"></textarea>
								<button class="pc-send" title="${__("Send")}" disabled>${ICON.send}</button>
						   </div>
						   <div class="pc-hint">${__("Enter to send · Shift + Enter for a new line · Drag & drop or paste files")}</div>
						   <div class="pc-drop-overlay">${ICON.upload}<span>${__("Drop files to send")}</span></div>`
						: `<div class="pc-readonly">${ICON.lock}<span>${__("View only: you are not a member of this project, so you can read but not send messages.")}</span></div>`
				}
			`);

			this.$msgs = this.$el.find(".pc-messages");
			this.$input = this.$el.find(".pc-input");
			this.$send = this.$el.find(".pc-send");
			this.$pill = this.$el.find(".pc-new-pill");
			this.bindShell();
		}

		async loadTaskCount(project) {
			// Count only the tasks this user is allowed to see (frappe.client.get_count respects permissions)
			try {
				const n = await frappe.db.count("Task", { filters: { project } });
				if (this.project === project && this.$el) this.$el.find(".pc-task-count").text(n ? n : "");
			} catch (e) {
				// ignore
			}
		}

		bindShell() {
			const project = this.project;
			this.$el.find(".pc-back").on("click", () => this.on_back && this.on_back());
			this.$el.find(".pc-open-full").on("click", () => frappe.set_route("project-chat", project));
			this.$el.find(".pc-open-project").on("click", () => frappe.set_route("Form", "Project", project));
			this.$el.find(".pc-open-tasks").on("click", () => openProjectTasks(project));
			this.loadTaskCount(project);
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
			this.$input.on("click", () => this.checkMention());
			this.$input.on("blur", () =>
				setTimeout(() => {
					// close only if focus really left the input (not when clicking the @ button / list)
					if (this.$input && document.activeElement !== this.$input[0]) this.closeMentions();
				}, 200)
			);
			this.$el
				.find(".pc-at")
				.on("mousedown", (e) => e.preventDefault()) // keep focus in the input
				.on("click", () => this.startMention());
			this.$el.find(".pc-mention-pop").on("mousedown", ".pc-mention-item", (e) => {
				e.preventDefault();
				this.pickMention(+$(e.currentTarget).attr("data-i"));
			});
			this.$input.on("keydown", (e) => {
				if (this.mention) {
					const n = this.mention.items.length;
					if (e.key === "ArrowDown" || e.key === "ArrowUp") {
						e.preventDefault();
						this.mention.index = (this.mention.index + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
						this.renderMentions();
						return;
					}
					if (e.key === "Enter" || e.key === "Tab") {
						e.preventDefault();
						this.pickMention(this.mention.index);
						return;
					}
					if (e.key === "Escape") {
						e.preventDefault();
						this.closeMentions();
						return;
					}
				}
				if (e.key === "Enter" && !e.shiftKey && !e.originalEvent.isComposing) {
					e.preventDefault();
					this.send();
				}
			});
			this.$send.on("click", () => this.send());
			const $file = this.$el.find(".pc-file-input");
			this.$el.find(".pc-attach").on("click", () => $file.trigger("click"));
			$file.on("change", () => {
				this.sendFiles($file[0].files);
				$file.val("");
			});
			this.$input.on("paste", (e) => {
				const cd = e.originalEvent && e.originalEvent.clipboardData;
				if (cd && cd.files && cd.files.length) {
					e.preventDefault();
					this.sendFiles(cd.files);
				}
			});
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
			const list = this.messages;
			for (let i = 0; i < list.length; i++) {
				const m = list[i];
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
					// Collect the run of automatic notes that follow each other on the same day
					const run = [m];
					while (
						i + 1 < list.length &&
						list[i + 1].message_type === "System" &&
						list[i + 1].name !== this.first_unread &&
						msgDate(list[i + 1]).toDateString() === day
					) {
						run.push(list[++i]);
					}
					html += this.systemHtml(run);
					prev = null;
					continue;
				}
				const grouped = !!prev && prev.sender === m.sender && d - msgDate(prev) < 5 * 60 * 1000;
				html += this.bubble(m, d, grouped);
				prev = m;
			}

			this.$msgs.html(html);
			this.$msgs.off("click.pcsys").on("click.pcsys", ".pc-sys-toggle", (e) => {
				const $g = $(e.currentTarget).closest(".pc-sys-group");
				const key = $g.attr("data-key");
				this._openSys = this._openSys || new Set();
				$g.toggleClass("open");
				if ($g.hasClass("open")) this._openSys.add(key);
				else this._openSys.delete(key);
			});
			const self = this;
			this.$msgs.find("img").on("load", function () {
				if (self._stickBottom) self.scrollBottom();
			});
		}

		// ------------------------------------------------- automatic notes
		// Merge notes about the same thing that happen close together:
		//   "📌 Task “X” assigned to Harsh" + "... assigned to Roshni" -> "... assigned to Harsh & Roshni"
		//   "Harsh joined the project" + "Roshni joined the project" -> "Harsh & Roshni joined the project"
		systemItems(run) {
			const out = [];
			for (const m of run) {
				const d = msgDate(m);
				const text = String(m.message || "");
				let kind = null;
				let key = "";
				let who = null;
				let r = text.match(/^(📌.+ assigned to )(.+)$/);
				if (r) {
					kind = "assign";
					key = r[1];
					who = r[2];
				} else if ((r = text.match(/^(.+) joined the project$/))) {
					kind = "join";
					who = r[1];
				}
				const last = out[out.length - 1];
				if (kind && last && last.kind === kind && last.key === key && d - last.d < 10 * 60 * 1000) {
					if (!last.who.includes(who)) last.who.push(who);
					last.d = d;
					continue;
				}
				out.push({ kind, key, who: who ? [who] : [], text, d });
			}
			const names = (a) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " & " + a[a.length - 1]);
			return out.map((it) => ({
				d: it.d,
				text:
					it.kind === "assign"
						? it.key + names(it.who)
						: it.kind === "join"
						? __("{0} joined the project", [names(it.who)])
						: it.text,
			}));
		}

		systemHtml(run) {
			const items = this.systemItems(run);
			const line = (it) =>
				`<div class="pc-system" title="${esc(fullStamp(it.d))}"><span><span class="pc-sys-text">${esc(it.text)}</span><em>${esc(timeStr(it.d))}</em></span></div>`;
			if (items.length < 3) return items.map(line).join("");

			// 3 or more notes in a row: fold the earlier ones, keep the latest visible
			const earlier = items.slice(0, -1);
			const key = run[0].name;
			const open = this._openSys && this._openSys.has(key);
			const from = timeStr(earlier[0].d);
			const to = timeStr(earlier[earlier.length - 1].d);
			return `
				<div class="pc-sys-group${open ? " open" : ""}" data-key="${esc(key)}">
					<div class="pc-system"><button class="pc-sys-toggle" type="button">
						<span class="pc-sys-caret">▸</span>${__("{0} earlier updates", [earlier.length])}
						<em>${esc(from === to ? from : from + " – " + to)}</em>
					</button></div>
					<div class="pc-sys-items">${earlier.map(line).join("")}</div>
				</div>
				${line(items[items.length - 1])}`;
		}

		bubble(m, d, grouped) {
			const mine = m.sender === ME();
			const member = this.members.find((x) => x.user === m.sender);
			const name = m.sender_name || (member && member.full_name) || m.sender;

			const att = this.attachmentHtml(m, mine);
			const cls = [
				"pc-row",
				mine ? "mine" : "",
				grouped ? "grouped" : "",
				m.failed ? "failed" : "",
				!mine && this.mentionsMe(m) ? "pc-mentioned" : "",
			].join(" ");
			return `
				<div class="${cls}" data-name="${esc(m.name)}">
					${mine ? "" : `<div class="pc-av-slot">${grouped ? "" : avatar(name, member && member.image, "sm")}</div>`}
					${(mine || this.is_admin) && !m.pending && !m.failed ? `<button class="pc-del" title="${__("Delete for everyone")}">${ICON.trash}</button>` : ""}
					${m.failed ? `<button class="pc-retry" title="${__("Not sent — click to retry")}">${ICON.alert}</button>` : ""}
					<div class="pc-bubble" title="${esc(fullStamp(d))}">
						${!mine && !grouped ? `<div class="pc-sender" style="color:${colorFor(name)}">${esc(name)}</div>` : ""}
						${att}
						${m.message ? `<div class="pc-text">${fmtText(m.message, this.mentionLabels(m))}</div>` : ""}
						<div class="pc-meta"><span>${esc(timeStr(d))}</span>${mine ? this.ticks(m) : ""}</div>
					</div>
				</div>`;
		}

		// ---------------------------------------------------------- mentions
		mentionsMe(m) {
			const ids = m.mentions || [];
			if (m.sender === ME() || !ids.length) return false;
			return ids.includes(ME()) || (ids.includes(ALL) && this.is_member);
		}

		mentionLabels(m) {
			const out = [];
			(m.mentions || []).forEach((u) => {
				if (u === ALL) {
					out.push({ label: "@all", me: m.sender !== ME() && this.is_member });
				} else {
					const mem = this.members.find((x) => x.user === u);
					if (mem) out.push({ label: "@" + mem.full_name, me: u === ME() });
				}
			});
			return out;
		}

		mentionCandidates(q) {
			q = String(q || "").toLowerCase();
			const list = this.members
				.filter((m) => m.user !== ME())
				.map((m) => ({ user: m.user, label: m.full_name, sub: m.user, image: m.image }));
			if (list.length > 1) list.unshift({ user: ALL, label: "all", sub: __("Notify everyone in this project"), all: true });
			return list
				.filter((x) => !q || x.label.toLowerCase().includes(q) || String(x.sub).toLowerCase().includes(q))
				.slice(0, 8);
		}

		checkMention() {
			const el = this.$input && this.$input[0];
			if (!el) return;
			const pos = el.selectionStart;
			const before = el.value.slice(0, pos);
			const match = before.match(/(^|\s)@([^\s@]{0,30})$/);
			if (!match) return this.closeMentions();
			const items = this.mentionCandidates(match[2]);
			if (!items.length) {
				if (match[2]) return this.closeMentions(); // typed a name nobody matches
				this.mention = null;
				this.$el
					.find(".pc-mention-pop")
					.html(
						`<div class="pc-mention-empty">${__(
							"No other members in this project yet. Add users to the project's Users table (or assign them a task) to mention them."
						)}</div>`
					)
					.addClass("show");
				return;
			}
			const keep = this.mention && this.mention.index < items.length ? this.mention.index : 0;
			this.mention = { start: pos - match[2].length - 1, end: pos, items, index: keep };
			this.renderMentions();
		}

		renderMentions() {
			const s = this.mention;
			const $p = this.$el.find(".pc-mention-pop");
			if (!s) return;
			$p.html(
				`<div class="pc-mention-head">${__("Mention someone")}</div>` +
					s.items
						.map(
							(it, i) => `
						<div class="pc-mention-item${i === s.index ? " active" : ""}" data-i="${i}">
							${it.all ? `<span class="pc-av pc-av-sm pc-av-all">@</span>` : avatar(it.label, it.image, "sm")}
							<div class="pc-mention-text">
								<div class="pc-mention-name">${it.all ? "@all" : esc(it.label)}</div>
								<div class="pc-mention-sub">${esc(it.sub)}</div>
							</div>
						</div>`
						)
						.join("")
			).addClass("show");
			const $active = $p.find(".pc-mention-item.active")[0];
			if ($active && $active.scrollIntoView) $active.scrollIntoView({ block: "nearest" });
		}

		closeMentions() {
			this.mention = null;
			this.$el.find(".pc-mention-pop").removeClass("show").empty();
		}

		pickMention(i) {
			const s = this.mention;
			const el = this.$input && this.$input[0];
			if (!s || !el || !s.items[i]) return;
			const it = s.items[i];
			const insert = "@" + (it.all ? "all" : it.label) + " ";
			el.value = el.value.slice(0, s.start) + insert + el.value.slice(s.end);
			const caret = s.start + insert.length;
			el.setSelectionRange(caret, caret);
			this.closeMentions();
			this.autosize();
			this.updateSend();
			el.focus();
		}

		startMention() {
			const el = this.$input && this.$input[0];
			if (!el) return;
			const pos = el.selectionStart || el.value.length;
			const needsSpace = pos > 0 && !/\s/.test(el.value[pos - 1]);
			const insert = (needsSpace ? " " : "") + "@";
			el.value = el.value.slice(0, pos) + insert + el.value.slice(pos);
			el.setSelectionRange(pos + insert.length, pos + insert.length);
			el.focus();
			this.checkMention();
		}

		collectMentions(text) {
			const out = [];
			this.members.forEach((m) => {
				if (m.user !== ME() && text.includes("@" + m.full_name) && !out.includes(m.user)) out.push(m.user);
			});
			if (/(^|\s)@all(\s|$|[.,!?])/i.test(text)) out.unshift(ALL);
			return out;
		}

		attachmentHtml(m) {
			if (!m.attachment && !m.uploading && !m.attachment_name) return "";
			const fname = m.attachment_name || String(m.attachment || "").split("/").pop();
			const ext = extOf(fname);
			const url = esc(m.attachment || "");
			const pct = Math.round((m.progress || 0) * 100);

			// still uploading
			if (m.uploading) {
				if (m.preview) {
					return `<div class="pc-img pc-uploading"><img src="${esc(m.preview)}" alt="">
						<span class="pc-img-progress"><span class="pc-progress"><span style="width:${pct}%"></span></span></span></div>`;
				}
				return `<div class="pc-file pc-uploading">${fileBadge(ext)}
					<span class="pc-file-info"><span class="pc-file-name">${esc(fname)}</span>
					<span class="pc-progress"><span style="width:${pct}%"></span></span></span></div>`;
			}
			if (!m.attachment) {
				// failed upload
				return `<div class="pc-file">${fileBadge(ext)}<span class="pc-file-info"><span class="pc-file-name">${esc(fname)}</span>
					<span class="pc-file-size">${esc(m.error || __("Upload failed"))}</span></span></div>`;
			}

			if (m.is_image || IMG_EXT_RE.test(ext)) {
				return `<a class="pc-img" href="${url}" target="_blank" rel="noopener"><img src="${url}" alt="${esc(fname)}" loading="lazy"></a>`;
			}
			if (VIDEO_EXT_RE.test(ext)) {
				return `<video class="pc-video" src="${url}" controls preload="metadata"></video>`;
			}
			if (AUDIO_EXT_RE.test(ext)) {
				return `<audio class="pc-audio" src="${url}" controls preload="metadata"></audio>`;
			}
			const meta = [fmtSize(m.attachment_size), ext.toUpperCase()].filter(Boolean).join(" · ");
			return `<a class="pc-file" href="${url}" target="_blank" rel="noopener" title="${esc(__("Open {0}", [fname]))}">
					${fileBadge(ext)}
					<span class="pc-file-info"><span class="pc-file-name">${esc(fname)}</span><span class="pc-file-size">${esc(meta)}</span></span>
					<span class="pc-file-dl">${ICON.download}</span>
				</a>`;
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
			this.checkMention();
			const now = Date.now();
			if ((this.$input.val() || "").trim() && now - (this._lastTyping || 0) > 3000) {
				this._lastTyping = now;
				PC.call("typing", { project: this.project }).catch(() => {});
			}
		}

		send() {
			const text = (this.$input.val() || "").trim();
			if (!text || !this.can_send) return;
			this.closeMentions();
			this.$input.val("");
			this.autosize();
			this.updateSend();
			this._lastTyping = 0;
			this.postMessage({ message: text });
		}

		// Any file type: PDF, Excel, Word, images, video, zip… (several at once)
		sendFiles(fileList) {
			const files = Array.from(fileList || []).filter(Boolean);
			if (!files.length || !this.can_send) return;
			const text = (this.$input && this.$input.val() || "").trim();
			if (this.$input) {
				this.$input.val("");
				this.autosize();
				this.updateSend();
			}
			files.forEach((file, i) => this.uploadAndSend(file, i === 0 ? text : ""));
		}

		async uploadAndSend(file, text = "") {
			const isImage = /^image\//.test(file.type || "") || IMG_EXT_RE.test(extOf(file.name));
			const tmp = this.addTemp({
				message: text,
				attachment_name: file.name,
				attachment_size: file.size,
				is_image: isImage,
				uploading: true,
				progress: 0,
				preview: isImage && window.URL ? URL.createObjectURL(file) : null,
				_file: file,
			});
			const project = tmp.project;
			try {
				const uploaded = await uploadFile(file, (p) => {
					tmp.progress = p;
					this.updateProgress(tmp);
				});
				tmp.uploading = false;
				tmp.attachment = uploaded.file_url;
				await this.sendTemp(tmp, { message: text, attachment: uploaded.file_url });
			} catch (e) {
				tmp.uploading = false;
				tmp.pending = false;
				tmp.failed = true;
				tmp.error = typeof e === "string" ? e : __("Upload failed");
				if (this.project === project) this.renderMessages();
				frappe.show_alert({ message: `${esc(file.name)}: ${esc(tmp.error)}`, indicator: "red" }, 7);
			}
		}

		updateProgress(tmp) {
			if (!this.$msgs) return;
			this.$msgs
				.find(`.pc-row[data-name="${tmp.name}"] .pc-progress > span`)
				.css("width", `${Math.round((tmp.progress || 0) * 100)}%`);
		}

		addTemp(fields) {
			const client_id = `c${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
			const tmp = Object.assign(
				{
					name: client_id,
					client_id,
					pending: true,
					project: this.project,
					sender: ME(),
					sender_name: frappe.session.user_fullname || ME(),
					message: "",
					attachment: null,
					attachment_name: null,
					is_image: false,
					message_type: "Text",
					creation: null,
					_date: new Date(),
				},
				fields
			);
			if (!tmp.mentions) tmp.mentions = this.collectMentions(tmp.message || "");
			this.messages.push(tmp);
			this.first_unread = null;
			this.renderMessages();
			this.scrollBottom();
			return tmp;
		}

		async sendTemp(tmp, { message = "", attachment = null }) {
			const project = tmp.project;
			try {
				const saved = await PC.call("send_message", {
					project,
					message,
					attachment,
					client_id: tmp.client_id,
					mentions: JSON.stringify(tmp.mentions || []),
				});
				if (saved) this.replaceTemp(tmp.client_id, saved);
			} catch (e) {
				tmp.pending = false;
				tmp.failed = true;
				if (this.project === project) this.renderMessages();
			}
		}

		postMessage({ message = "", attachment = null, attachment_name = null }) {
			const tmp = this.addTemp({
				message,
				attachment,
				attachment_name,
				is_image: !!attachment && IMG_EXT_RE.test(extOf(attachment)),
			});
			return this.sendTemp(tmp, { message, attachment });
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
			if (m._file && !m.attachment) {
				this.uploadAndSend(m._file, m.message); // upload failed -> upload again
			} else {
				this.postMessage({ message: m.message, attachment: m.attachment, attachment_name: m.attachment_name });
			}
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
			else if (event === "pc_updated") {
				const i = this.messages.findIndex((m) => m.name === data.name);
				if (i < 0) return this.onMessage(data);
				this.messages[i] = Object.assign({}, this.messages[i], data);
				const stick = this.nearBottom();
				this.renderMessages();
				if (stick) this.scrollBottom();
			} else if (event === "pc_deleted") {
				this.messages = this.messages.filter((m) => m.name !== data.name);
				this.renderMessages();
			} else if (event === "pc_read") {
				this.reads[data.user] = data.last_read_on;
				const top = this.$msgs[0].scrollTop;
				this.renderMessages();
				this.$msgs[0].scrollTop = top;
			} else if (event === "pc_typing") this.showTyping(data);
			else if (event === "pc_members") this.load(this.project);
			else if (event === "pc_project_image") {
				// Logo uploaded / removed in the Project sidebar: swap the header picture only
				this.info = Object.assign({}, this.info, { image: data.image || null });
				const p = this.info;
				const title = p.project_name || p.name || this.project;
				this.$el.find(".pc-header > .pc-av").replaceWith(avatar(title, p.image, "lg"));
			}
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
				this.convs = sortConvs((await PC.call("get_conversations")) || []);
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
			if (c) {
				c.unread = 0;
				c.mentions = 0;
			}
			this.renderList();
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
							${avatar(title, c.image, "md")}
							<div class="pc-conv-body">
								<div class="pc-conv-top">
									<span class="pc-conv-name" title="${esc(title)}">${esc(title)}</span>
									${
										c.member === false
											? c.can_send
												? `<span class="pc-tag pc-tag-admin">${__("Admin")}</span>`
												: `<span class="pc-tag">${__("View only")}</span>`
											: ""
									}
									<span class="pc-conv-time${c.unread ? " unread" : ""}">${esc(t)}</span>
								</div>
								<div class="pc-conv-bottom">
									<span class="pc-conv-preview">${this.preview(c)}</span>
									${c.mentions ? `<span class="pc-badge pc-badge-at" title="${__("You were mentioned")}">@</span>` : ""}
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
				if (data.sender !== ME() && data.message_type !== "System" && !viewing && c.member !== false) {
					c.unread = (c.unread || 0) + 1;
					if (mentionsMe(data)) c.mentions = (c.mentions || 0) + 1;
				}
				sortConvs(this.convs);
				this.renderList();
			} else if (event === "pc_typing") {
				c._typing_until = Date.now() + 4500;
				this.renderList();
				setTimeout(() => this.renderList(), 4600);
			} else if (event === "pc_read" && data.user === ME()) {
				c.unread = 0;
				c.mentions = 0;
				this.renderList();
			} else if (event === "pc_updated") {
				if (c.last_message && c.last_message.name === data.name) {
					c.last_message = Object.assign({}, c.last_message, data);
					this.renderList();
				}
			} else if (event === "pc_project_image") {
				c.image = data.image || null;
				sortConvs(this.convs);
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
	// New messages go to the ERPNext notification bell (server side).
	// The small in-app pop-up below is optional ("Show a pop-up ..." in Project Chat Settings, off by default).
	// No browser / Windows desktop notifications are used.
	function notify(m) {
		if (!m || m.sender === ME() || m.message_type === "System") return;
		// Admins receive every project's messages live, but popups only for their own projects
		if (Array.isArray(m.members) && !m.members.includes(ME())) return;
		const boot = (frappe.boot && frappe.boot.project_chat) || {};
		if (!boot.notify) return;
		if (document.hidden) return;
		const showing = [...PC.views].some((v) => v.project === m.project && v.isVisible());
		if (showing) return;

		const where = m.project_name || m.project;
		const text = m.message ? m.message.slice(0, 120) : m.is_image ? "📷 " + __("Photo") : "📎 " + __("Attachment");
		const mentioned = mentionsMe(m);
		const heading = mentioned
			? __("{0} mentioned you", [m.sender_name])
			: m.sender_name;

		const $alert = frappe.show_alert(
			{
				message: `<div class="pc-toast"><div><div><b>${esc(heading)}</b> <span class="text-muted">· ${esc(where)}</span></div><div class="pc-toast-text">${esc(text)}</div></div></div>`,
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
		["pc_message", "pc_updated", "pc_deleted", "pc_read", "pc_typing", "pc_members", "pc_project_image"].forEach((ev) =>
			frappe.realtime.on(ev, dispatch(ev))
		);
	}
	$(document).on("app_ready", bindRealtime);
	if (frappe.realtime && frappe.realtime.socket) bindRealtime();

	PC.ChatView = ChatView;
	PC.ChatApp = ChatApp;
})();
