
import logging

from observability.logging_config import (
    configure_logging,
    LOG_FILE
)


def test_logging():

    configure_logging()

    logger = logging.getLogger("setuhaul.test")

    logger.debug("Debug message: database layer.")
    logger.info("Shipment retrieval started.")
    logger.warning("ETA confidence is LOW.")
    logger.error("Test error message.")

    # Flush handlers so the file can be inspected
    for handler in logging.getLogger().handlers:
        handler.flush()

    assert LOG_FILE.exists()

    with open(LOG_FILE, "r", encoding="utf-8") as file:
        content = file.read()

    assert "Shipment retrieval started." in content
    assert "ETA confidence is LOW." in content
    assert "Debug message: database layer." in content

    print("Logging configuration test: PASS")
    print("Log file:", LOG_FILE)


if __name__ == "__main__":
    test_logging()
