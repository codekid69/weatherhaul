"""Stateless JSON API: no database, sessions, users or templates."""

import os

DEBUG = os.environ.get("DJANGO_DEBUG") == "1"

# Nothing is signed (no sessions, cookies or tokens), so a fixed fallback is safe here.
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "unused-nothing-is-signed")

ALLOWED_HOSTS = os.environ.get("ALLOWED_HOSTS", "localhost,127.0.0.1,.vercel.app").split(",")

INSTALLED_APPS = ["planner"]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.common.CommonMiddleware",
]
ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
DATABASES = {}

USE_TZ = True
TIME_ZONE = "UTC"
APPEND_SLASH = False

LOGGING = {
    "version": 1,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": "WARNING"},
}
