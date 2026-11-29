import pytest

from agents.driver_exception_tools import (
    _validate_driver_declared_eta,
)

def test_accepts_eta_explicitly_present_in_driver_message():
    eta = "2026-11-29T18:30:00+05:30"

    result = _validate_driver_declared_eta(
        declared_eta_ts=eta,
        latest_driver_message=f"My expected arrival is {eta}.",
    )

    assert result == eta

def test_returns_none_when_eta_is_not_provided():
    result = _validate_driver_declared_eta(
        declared_eta_ts=None,
        latest_driver_message="My truck has broken down.",
    )

    assert result is None

def test_rejects_eta_not_present_in_driver_message():
    with pytest.raises(ValueError, match="explicitly stated"):
        _validate_driver_declared_eta(
            declared_eta_ts="2026-11-29T18:30:00+05:30",
            latest_driver_message="My truck has broken down.",
        )

def test_rejects_invalid_eta_format():
    with pytest.raises(ValueError, match="ISO-8601"):
        _validate_driver_declared_eta(
            declared_eta_ts="tomorrow evening",
            latest_driver_message="My ETA is tomorrow evening.",
        )

def test_rejects_eta_without_timezone():
    with pytest.raises(ValueError, match="timezone"):
        _validate_driver_declared_eta(
            declared_eta_ts="2026-11-29T18:30:00",
            latest_driver_message="My ETA is 2026-11-29T18:30:00.",
        )

def test_rejects_blank_eta():
    with pytest.raises(ValueError, match="blank"):
        _validate_driver_declared_eta(
            declared_eta_ts="   ",
            latest_driver_message="My truck has broken down.",
        )

def test_rejects_eta_when_driver_message_is_empty():
    with pytest.raises(ValueError, match="explicitly stated"):
        _validate_driver_declared_eta(
            declared_eta_ts="2026-11-29T18:30:00+05:30",
            latest_driver_message="",
        )