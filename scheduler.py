"""Daily expiry check. Run as a daemon:  python scheduler.py
   Or from cron (no daemon):            python scheduler.py --once"""
import logging
import sys
from datetime import date, timedelta
from typing import Optional

from apscheduler.schedulers.blocking import BlockingScheduler

import config
import database as db
from notifier import format_member_message, get_notifiers

log = logging.getLogger(__name__)


def run_expiry_check(today: Optional[date] = None, force: bool = False) -> int:
    """Send reminders for members expiring in exactly 30/7/5/1 days.
    force=True resends even if a reminder was already sent (manual runs).
    Returns the number of reminders sent."""
    today = today or date.today()
    notifiers = get_notifiers()
    if not notifiers:
        log.warning("No notifier configured (set BOT_TOKEN and CHAT_ID in .env).")
        return 0

    sent = 0
    for days in config.REMINDER_DAYS:
        for member in db.members_expiring_on(today + timedelta(days=days)):
            if not force and db.was_notified(member, days):
                continue                                   # already sent
            text = format_member_message(member, days)
            # Log only if at least one channel succeeded, so failures can retry.
            if any([n.send(text) for n in notifiers]):
                db.log_notification(member, days)
                sent += 1
                log.info("Reminder sent: %s (%d days)", member.name, days)
    log.info("Expiry check done. %d reminder(s) sent.", sent)
    return sent


def start_daemon() -> None:
    sched = BlockingScheduler()
    sched.add_job(run_expiry_check, "cron",
                  hour=config.NOTIFY_HOUR, minute=config.NOTIFY_MINUTE,
                  misfire_grace_time=3600, coalesce=True)
    log.info("Scheduler running; daily at %02d:%02d. Ctrl+C to stop.",
             config.NOTIFY_HOUR, config.NOTIFY_MINUTE)
    run_expiry_check()                    # also check once at startup
    try:
        sched.start()
    except (KeyboardInterrupt, SystemExit):
        log.info("Scheduler stopped.")


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    db.init_db()
    run_expiry_check() if "--once" in sys.argv else start_daemon()