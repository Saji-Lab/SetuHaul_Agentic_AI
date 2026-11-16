
import logging
from logging.handlers import RotatingFileHandler
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

LOG_DIR = BASE_DIR / "logs"
LOG_DIR.mkdir(parents=True, exist_ok=True)

LOG_FILE = LOG_DIR / "setuhaul.log"


def configure_logging():

    root_logger = logging.getLogger()
    root_logger.setLevel(logging.DEBUG)

    formatter = logging.Formatter(
        "%(asctime)s | %(levelname)s | "
        "%(name)s | %(message)s"
    )

    # Configure console handler only once
    if not any(
        handler.get_name() == "setuhaul_console"
        for handler in root_logger.handlers
    ):
        console_handler = logging.StreamHandler()
        console_handler.set_name("setuhaul_console")
        console_handler.setLevel(logging.INFO)
        console_handler.setFormatter(formatter)

        root_logger.addHandler(console_handler)

    # Configure rotating file handler only once
    if not any(
        handler.get_name() == "setuhaul_file"
        for handler in root_logger.handlers
    ):
        file_handler = RotatingFileHandler(
            LOG_FILE,
            maxBytes=5 * 1024 * 1024,
            backupCount=3,
            encoding="utf-8"
        )

        file_handler.set_name("setuhaul_file")
        file_handler.setLevel(logging.DEBUG)
        file_handler.setFormatter(formatter)

        root_logger.addHandler(file_handler)

    logging.getLogger(__name__).info(
        "SetuHaul logging initialized."
    )
