<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Alex
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\CalendarIcsDragAndDrop\Listener;

use OCA\CalendarIcsDragAndDrop\AppInfo\Application;
use OCP\AppFramework\Http\Events\BeforeTemplateRenderedEvent;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\AppFramework\Services\IInitialState;
use OCP\Config\IUserConfig;
use OCP\EventDispatcher\Event;
use OCP\EventDispatcher\IEventListener;
use OCP\IUserSession;
use OCP\Util;

/**
 * @template-implements IEventListener<BeforeTemplateRenderedEvent>
 */
class CalendarPageListener implements IEventListener {
	/** Calendar that Nextcloud creates for each user */
	private const PERSONAL_CALENDAR = 'personal';

	public function __construct(
		private IInitialState $initialState,
		private IUserConfig $userConfig,
		private IUserSession $userSession,
	) {
	}

	public function handle(Event $event): void {
		if (!($event instanceof BeforeTemplateRenderedEvent) || $event->getResponse()->getApp() !== 'calendar') {
			return;
		}

		$user = $this->userSession->getUser();
		// Not on public pages, like shared calendars
		if ($user === null || $event->getResponse()->getRenderAs() !== TemplateResponse::RENDER_AS_USER) {
			return;
		}

		// The same setting that Nextcloud uses to save invitations
		$calendar = $this->userConfig->getValueString($user->getUID(), 'dav', 'defaultCalendar', self::PERSONAL_CALENDAR);
		$this->initialState->provideInitialState('calendar', $calendar);
		Util::addStyle(Application::APP_ID, 'main');
		Util::addScript(Application::APP_ID, 'main');
	}
}
