/**
 * SPDX-FileCopyrightText: 2026 Alex
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/*
 * Calendar can import files, but not by drag and drop. This script adds dropped
 * .ics files to the default calendar of the user with the CalDAV API.
 */
(function() {
	'use strict'

	const input = document.getElementById('initial-state-calendar_ics_drag_and_drop-calendar')
	if (!input) {
		return
	}
	const calendar = JSON.parse(atob(input.value))

	/**
	 * Get a property of a component. Long lines must be unfolded before.
	 *
	 * @param {string[]} lines Lines of the component
	 * @param {string} name Name of the property
	 * @return {{params: string, value: string}|null}
	 */
	function getProperty(lines, name) {
		// Quoted parameters may contain colons
		const pattern = new RegExp(`^${name}((?:;(?:"[^"]*"|[^":])*)?):(.*)$`, 'i')
		let depth = 0
		for (const line of lines) {
			if (/^BEGIN:/i.test(line)) {
				depth++
			} else if (/^END:/i.test(line)) {
				depth--
			} else if (depth === 1) {
				// Deeper components like alarms can have the same properties
				const match = pattern.exec(line)
				if (match) {
					return { params: match[1], value: match[2].trim() }
				}
			}
		}
		return null
	}

	/**
	 * Break a line into parts of at most 75 bytes, as the standard asks for
	 */
	function fold(line) {
		const encoder = new TextEncoder()
		const parts = ['']
		let bytes = 0
		for (const char of line) {
			const size = encoder.encode(char).length
			if (bytes + size > 75) {
				parts.push(' ')
				bytes = 1
			}
			parts[parts.length - 1] += char
			bytes += size
		}
		return parts.join('\r\n')
	}

	/**
	 * Split a file into the objects that CalDAV can store: one per UID, without METHOD
	 *
	 * @param {string} ics Content of the file
	 * @return {{uid: string, ics: string, main: string[]}[]}
	 */
	function splitIcs(ics) {
		const lines = ics.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n').filter((line) => line.trim() !== '')
		const header = []
		const timezones = []
		const objects = new Map()
		let component = null
		let depth = 0

		for (const line of lines) {
			if (/^(BEGIN|END):VCALENDAR\s*$/i.test(line)) {
				continue
			}
			if (/^BEGIN:/i.test(line) && depth++ === 0) {
				component = []
			}
			if (!component) {
				if (!/^METHOD[;:]/i.test(line)) {
					header.push(line)
				}
				continue
			}
			component.push(line)
			if (/^END:/i.test(line) && --depth === 0) {
				const type = component[0].slice('BEGIN:'.length).trim().toUpperCase()
				if (type === 'VTIMEZONE') {
					timezones.push(...component)
				} else if (['VEVENT', 'VTODO', 'VJOURNAL'].includes(type)) {
					let uid = getProperty(component, 'UID')?.value
					if (!uid) {
						uid = crypto.randomUUID()
						component.splice(1, 0, 'UID:' + uid)
					}
					// Changed occurrences of a repeating event have the same UID
					objects.set(uid, [...(objects.get(uid) ?? []), component])
				}
				component = null
			}
		}

		return [...objects].map(([uid, components]) => ({
			uid,
			ics: ['BEGIN:VCALENDAR', ...header, ...timezones, ...components.flat(), 'END:VCALENDAR', ''].map(fold).join('\r\n'),
			main: components.find((lines) => !getProperty(lines, 'RECURRENCE-ID')) ?? components[0],
		}))
	}

	/**
	 * @param {string[]} lines Lines of the event
	 * @return {string} Title and start of the event
	 */
	function describe(lines) {
		const title = getProperty(lines, 'SUMMARY')?.value
			.replace(/\\([\\,;nN])/g, (_, char) => char.toLowerCase() === 'n' ? ' ' : char) || 'Event'
		const start = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{2}(Z?))?/.exec(getProperty(lines, 'DTSTART')?.value ?? '')
		if (!start) {
			return title
		}
		const [, year, month, day, hour, minute, utc] = start
		const parts = [year, month - 1, day, hour ?? 0, minute ?? 0].map(Number)
		// Times with a time zone are shown as they are in the file
		const date = utc ? new Date(Date.UTC(...parts)) : new Date(...parts)
		const time = hour === undefined ? {} : { hour: '2-digit', minute: '2-digit' }
		return title + ' – ' + new Intl.DateTimeFormat(document.documentElement.lang || undefined, { day: 'numeric', month: 'short', year: 'numeric', ...time }).format(date)
	}

	/**
	 * @param {object} object Object of splitIcs()
	 * @return {Promise<'added'|'exists'>}
	 */
	async function save({ uid, ics }) {
		const name = uid.replace(/[^a-zA-Z0-9._-]/g, '_')
		const path = [OC.getCurrentUser().uid, calendar, name + '.ics'].map(encodeURIComponent).join('/')
		const response = await fetch(OC.linkToRemote('dav') + '/calendars/' + path, {
			method: 'PUT',
			credentials: 'same-origin',
			headers: {
				requesttoken: OC.requestToken,
				'Content-Type': 'text/calendar; charset=utf-8',
				// Never replace an existing event
				'If-None-Match': '*',
				// Do not send invitations to the participants
				'X-NC-Scheduling': 'false',
			},
			body: ics,
		})
		if (response.ok) {
			return 'added'
		}
		const text = await response.text()
		// The event can also exist under another file name
		if (response.status === 412 || /no-uid-conflict|uid already exists/i.test(text)) {
			return 'exists'
		}
		throw new Error('HTTP ' + response.status + ' ' + text)
	}

	function showToast(message, isError = false) {
		const toast = document.createElement('div')
		toast.className = 'calendar-ics-toast' + (isError ? ' calendar-ics-toast--error' : '')
		toast.setAttribute('role', isError ? 'alert' : 'status')
		toast.textContent = message
		let container = document.querySelector('.calendar-ics-toasts')
		if (!container) {
			container = document.createElement('div')
			container.className = 'calendar-ics-toasts'
			document.body.append(container)
		}
		container.append(toast)
		setTimeout(() => toast.remove(), isError ? 10000 : 5000)
	}

	async function addFile(file) {
		let objects
		try {
			objects = splitIcs(await file.text())
		} catch (error) {
			console.error('calendar_ics_drag_and_drop: could not read the file', error)
			objects = []
		}
		if (objects.length === 0) {
			showToast(`No events found in ${file.name}`, true)
			return
		}

		const added = []
		const existing = []
		let failed = 0
		for (const object of objects) {
			try {
				(await save(object) === 'added' ? added : existing).push(object)
			} catch (error) {
				failed++
				console.error('calendar_ics_drag_and_drop: could not add an event', error)
			}
		}

		if (added.length > 0) {
			showToast(added.length === 1 ? `Added: ${describe(added[0].main)}` : `Added ${added.length} events`)
		}
		if (existing.length > 0) {
			showToast(existing.length === 1 ? `Already in your calendar: ${describe(existing[0].main)}` : `${existing.length} events are already in your calendar`)
		}
		if (failed > 0) {
			showToast(objects.length === 1 ? `Could not add ${file.name}` : `Could not add ${failed} ${failed === 1 ? 'event' : 'events'} of ${file.name}`, true)
		}
	}

	const hasFiles = (event) => event.dataTransfer?.types.includes('Files') ?? false

	// Allow to drop files. Other things can still be dragged as usual.
	for (const name of ['dragenter', 'dragover']) {
		window.addEventListener(name, (event) => {
			if (hasFiles(event)) {
				event.preventDefault()
			}
		}, true)
	}

	window.addEventListener('drop', async (event) => {
		if (!hasFiles(event)) {
			return
		}
		// Otherwise the browser leaves the page to open the file
		event.preventDefault()
		const files = [...event.dataTransfer.files].filter((file) => /\.ics$/i.test(file.name))
		if (files.length === 0) {
			return
		}
		event.stopPropagation()
		for (const file of files) {
			await addFile(file)
		}
	}, true)
})()
