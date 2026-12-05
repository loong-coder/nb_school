import argparse

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from app import create_app
from app.db import get_session
from app.models import Base
from app.seed import seed_all
from app.storage import get_storage


def ensure_database(app) -> None:
    url = make_url(app.config["SQLALCHEMY_DATABASE_URI"])
    if url.get_backend_name() != "mysql":
        return

    database = url.database
    server_url = url.set(database=None)
    engine = create_engine(server_url)
    try:
        with engine.connect() as connection:
            connection.execute(
                text(
                    f"CREATE DATABASE IF NOT EXISTS `{database}` "
                    "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
                )
            )
            connection.commit()
    finally:
        engine.dispose()


def init_schema(app) -> None:
    Base.metadata.create_all(app.extensions["db_engine"])


def main() -> None:
    parser = argparse.ArgumentParser(description="nb_school backend management")
    subparsers = parser.add_subparsers(dest="command", required=True)
    init_parser = subparsers.add_parser("init-db", help="create database and tables")
    init_parser.add_argument("--seed", action="store_true", help="insert demo data")

    args = parser.parse_args()
    app = create_app()
    with app.app_context():
        if args.command == "init-db":
            ensure_database(app)
            init_schema(app)
            storage = get_storage()
            storage.ensure_bucket()
            if args.seed:
                seed_all(get_session(), storage)
            print("init-db: done")


if __name__ == "__main__":
    main()
