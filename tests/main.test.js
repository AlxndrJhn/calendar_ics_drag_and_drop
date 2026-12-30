/**
 * SPDX-FileCopyrightText: 2026 Alex
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { test } = require('node:test')
const vm = require('node:vm')

const script = readFileSync(join(__dirname, '../js/main.js'), 'utf8')

/** Drop files on a fake page and return the requests and messages */
async function drop(files, { respond = () => [201, ''], types = ['Files'], calendar = 'personal' } = {}) {
	const result = { requests: [], toasts: [], prevented: false }
	const listeners = {}
	const element = () => ({ setAttribute() {}, append(child) { result.toasts.push(child.textContent) }, remove() {} })
	let container = null
	vm.runInNewContext(script, {
		window: { addEventListener: (name, listener) => { listeners[name] = listener } },
		document: {
			documentElement: { lang: 'en' },
			getElementById: () => calendar && { value: btoa(JSON.stringify(calendar)) },
			querySelector: () => container,
			createElement: element,
			body: { append: (child) => { container = child } },
		},
		OC: { requestToken: 'token', getCurrentUser: () => ({ uid: 'anna b' }), linkToRemote: (name) => '/remote.php/' + name },
		fetch: async (url, options) => {
			result.requests.push({ url, ...options })
			const [status, text] = respond(url)
			return { ok: status < 300, status, text: async () => text }
		},
		crypto: { randomUUID: () => 'random' },
		console: { error() {} },
		setTimeout() {},
		atob,
		TextEncoder,
	})
	await listeners.drop?.({
		dataTransfer: { types, files: Object.entries(files).map(([name, text]) => ({ name, text: async () => text })) },
		preventDefault() { result.prevented = true },
		stopPropagation() {},
	})
	return result
}

const calendar = (...lines) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:test', ...lines, 'END:VCALENDAR', ''].join('\r\n')
const event = (uid, ...lines) => ['BEGIN:VEVENT', ...(uid ? ['UID:' + uid] : []), ...lines, 'END:VEVENT']
const zone = ['BEGIN:VTIMEZONE', 'TZID:Europe/Berlin', 'BEGIN:STANDARD', 'DTSTART:19701025T030000', 'END:STANDARD', 'END:VTIMEZONE']

test('adds an event to the default calendar', async () => {
	const { requests, toasts } = await drop({ 'a.ICS': calendar('METHOD:REQUEST', ...zone, ...event('a@b/c', 'SUMMARY;LANGUAGE=en:Dinner\\, late', 'DTSTART;TZID="Europe/Berlin":20270114T193000')) }, { calendar: 'work' })
	assert.equal(requests.length, 1)
	assert.equal(requests[0].url, '/remote.php/dav/calendars/anna%20b/work/a_b_c.ics')
	assert.equal(requests[0].headers['If-None-Match'], '*')
	assert.equal(requests[0].headers['X-NC-Scheduling'], 'false')
	assert.equal(requests[0].body, calendar(...zone, ...event('a@b/c', 'SUMMARY;LANGUAGE=en:Dinner\\, late', 'DTSTART;TZID="Europe/Berlin":20270114T193000')))
	assert.match(toasts[0], /^Added: Dinner, late – Jan 14, 2027, 0?7:30/)
})

test('splits a file by UID and keeps changed occurrences together', async () => {
	const { requests, toasts } = await drop({ 'a.ics': calendar(...zone, ...event('1', 'RECURRENCE-ID:20270115T100000Z'), ...event('2'), ...event('1', 'RRULE:FREQ=DAILY')) })
	assert.equal(requests.length, 2)
	assert.equal(requests[0].body.match(/BEGIN:VEVENT/g).length, 2)
	assert.equal(requests[1].body, calendar(...zone, ...event('2')))
	assert.deepEqual(toasts, ['Added 2 events'])
})

test('reads and writes folded lines', async () => {
	const { requests } = await drop({ 'a.ics': calendar(...event('long-\r\n id', 'DESCRIPTION:' + 'ä'.repeat(100))).replace(/\r\n/g, '\n') })
	assert.match(requests[0].url, /\/long-id\.ics$/)
	assert.ok(requests[0].body.split('\r\n').every((line) => Buffer.byteLength(line) <= 75))
	assert.ok(requests[0].body.replace(/\r\n /g, '').includes('ä'.repeat(100)))
})

test('ignores properties of alarms and shows all-day events without a time', async () => {
	const { toasts } = await drop({ 'a.ics': calendar(...event('1', 'BEGIN:VALARM', 'SUMMARY:Alarm', 'END:VALARM', 'SUMMARY:Trip', 'DTSTART;VALUE=DATE:20270114')) })
	assert.deepEqual(toasts, ['Added: Trip – Jan 14, 2027'])
})

test('gives events without a UID one', async () => {
	const { requests } = await drop({ 'a.ics': calendar(...event(null, 'SUMMARY:x')) })
	assert.match(requests[0].url, /\/random\.ics$/)
	assert.match(requests[0].body, /BEGIN:VEVENT\r\nUID:random\r\n/)
})

test('tells about existing events and errors', async () => {
	const one = { 'a.ics': calendar(...event('1', 'SUMMARY:x')) }
	assert.deepEqual((await drop(one, { respond: () => [412, ''] })).toasts, ['Already in your calendar: x'])
	assert.deepEqual((await drop(one, { respond: () => [409, '<cal:no-uid-conflict/>'] })).toasts, ['Already in your calendar: x'])
	assert.deepEqual((await drop(one, { respond: () => [500, ''] })).toasts, ['Could not add a.ics'])
	assert.deepEqual((await drop({ 'a.ics': 'text' })).toasts, ['No events found in a.ics'])
	const two = { 'a.ics': calendar(...event('1'), ...event('2'), ...event('3')) }
	assert.deepEqual((await drop(two, { respond: (url) => [url.endsWith('/2.ics') ? 500 : 201, ''] })).toasts, ['Added 2 events', 'Could not add 1 event of a.ics'])
})

test('only handles .ics files', async () => {
	const other = await drop({ 'a.pdf': 'x' })
	assert.equal(other.prevented, true)
	assert.equal(other.requests.length, 0)
	assert.equal((await drop({}, { types: ['text/plain'] })).prevented, false)
	assert.equal((await drop({ 'a.ics': calendar(...event('1')) }, { calendar: null })).requests.length, 0)
})
