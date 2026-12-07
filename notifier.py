"""Pluggable messaging. To add a channel (email, SMS, ...):
   1. subclass BaseNotifier and implement is_configured() and send()
   2. add an instance to get_notifiers() below. Nothing else changes."""
import logging
from abc import ABC, abstractmethod
from typing import List, Tuple

import requests

import config
from models import Member

log = logging.getLogger(__name__)


def format_member_message(member: Member, days_before: int) -> str:
    """Plain-text Telegram reminder with the member's full details."""
    return (
        f"Gym Membership Expiry Reminder\n"
        f"Expires in {days_before} day(s)\n"
        f"------------------------------\n"
        f"Name:    {member.name}\n"
        f"Phone:   {member.phone}\n"
        f"Email:   {member.email or '-'}\n"
        f"Plan:    {member.plan}\n"
        f"Joined:  {member.date_of_join}\n"
        f"Expires: {member.date_of_expiry}\n"
        f"Age:     {member.age}\n"
        f"Sex:     {member.sex}"
    )


def _gym_name() -> str:
    """The club name from Settings (never a hard-coded brand)."""
    try:
        import database as db
        return str(db.get_settings().get("gymName") or "").strip() or "the gym"
    except Exception:
        return "the gym"


def format_welcome_message(member: Member, receipt_id: str, amount: int) -> str:
    return (
        f"Welcome to {_gym_name()}!\n"
        f"------------------------------\n"
        f"Member:  {member.name} (#{member.id})\n"
        f"Phone:   {member.phone}\n"
        f"Plan:    {member.plan}\n"
        f"Joined:  {member.date_of_join}\n"
        f"Expires: {member.date_of_expiry}\n"
        f"Receipt: #{receipt_id} (INR {amount:,})"
    )


def format_renewal_message(member: Member, receipt_id: str, amount: int) -> str:
    return (
        f"Membership Renewed - {_gym_name()}\n"
        f"------------------------------\n"
        f"Member:      {member.name} (#{member.id})\n"
        f"Phone:       {member.phone}\n"
        f"Plan:        {member.plan}\n"
        f"New Expiry:  {member.date_of_expiry}\n"
        f"Receipt:     #{receipt_id} (INR {amount:,})"
    )


def format_receipt_message(payment: dict) -> str:
    return (
        f"Digital Receipt - {_gym_name()}\n"
        f"------------------------------\n"
        f"Receipt No: #{payment['id']}\n"
        f"Member:     {payment['memberName']} (#{payment['memberId']})\n"
        f"Phone:      {payment['memberPhone']}\n"
        f"Plan:       {payment['planDescription']}\n"
        f"Amount:     INR {int(payment['amount']):,}\n"
        f"Mode:       {payment['method']}\n"
        f"Date:       {payment['date']} {payment['time']}\n"
        f"Status:     {payment['status']}"
    )


def _redact(text: object) -> str:
    """requests' exception messages embed the full request URL, which contains
    the bot token. Never let it reach logs or the browser."""
    out = str(text)
    if config.BOT_TOKEN:
        out = out.replace(config.BOT_TOKEN, "<BOT_TOKEN>")
    return out


class BaseNotifier(ABC):
    name = "base"

    @abstractmethod
    def is_configured(self) -> bool: ...

    @abstractmethod
    def send(self, text: str) -> bool:
        """Return True on success, False on failure (never raise)."""


class TelegramNotifier(BaseNotifier):
    name = "telegram"

    def is_configured(self) -> bool:
        return bool(config.BOT_TOKEN and config.CHAT_ID)

    def send_with_status(self, text: str) -> Tuple[bool, str]:
        if not self.is_configured():
            return False, "Telegram BOT_TOKEN or CHAT_ID is not configured in .env"
        url = f"https://api.telegram.org/bot{config.BOT_TOKEN}/sendMessage"
        try:
            resp = requests.post(
                url,
                json={"chat_id": config.CHAT_ID, "text": text},
                timeout=10,
            )
            if resp.ok:
                return True, "Delivered via Telegram Bot"
            log.error("Telegram error %s: %s", resp.status_code, _redact(resp.text))
            return False, f"Telegram API error {resp.status_code}"
        except requests.RequestException as exc:
            log.error("Telegram request failed: %s", _redact(exc))
            return False, "Telegram network error. Check the internet connection and try again."

    def send(self, text: str) -> bool:
        ok, _ = self.send_with_status(text)
        return ok


def get_notifiers() -> List[BaseNotifier]:
    """All channels that are configured and ready."""
    return [n for n in (TelegramNotifier(),) if n.is_configured()]


def send_telegram_message(text: str) -> Tuple[bool, str]:
    """Send a Telegram message and return (success, detail)."""
    return TelegramNotifier().send_with_status(text)
