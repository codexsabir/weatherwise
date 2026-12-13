import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]
DEBUG = os.getenv("DEBUG", "false").lower() == "true"
IS_HOSTED = bool(
    os.getenv("RENDER")
    or os.getenv("RAILWAY_ENVIRONMENT_ID")
    or os.getenv("VERCEL_ENV")
)
SECRET_KEY = os.getenv(
    "SECRET_KEY", "local-development-only-weatherwise-not-for-production"
)
if IS_HOSTED and SECRET_KEY.startswith("local-development"):
    raise RuntimeError("Set SECRET_KEY in production.")
ALLOWED_HOSTS = ["localhost", "127.0.0.1", "testserver"] + [
    h.strip() for h in os.getenv("ALLOWED_HOSTS", "").split(",") if h.strip()
]
if os.getenv("RENDER_EXTERNAL_HOSTNAME"):
    ALLOWED_HOSTS.append(os.environ["RENDER_EXTERNAL_HOSTNAME"])
if os.getenv("RAILWAY_PUBLIC_DOMAIN"):
    ALLOWED_HOSTS.append(os.environ["RAILWAY_PUBLIC_DOMAIN"])
if os.getenv("RAILWAY_ENVIRONMENT_ID"):
    ALLOWED_HOSTS.append("healthcheck.railway.app")
for domain_variable in (
    "VERCEL_URL",
    "VERCEL_BRANCH_URL",
    "VERCEL_PROJECT_PRODUCTION_URL",
):
    if os.getenv(domain_variable):
        ALLOWED_HOSTS.append(os.environ[domain_variable])
ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
INSTALLED_APPS = ["django.contrib.staticfiles", "routing"]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.middleware.gzip.GZipMiddleware",
    "django.middleware.common.CommonMiddleware",
    "routing.middleware.ResponsePolicyMiddleware",
]
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "frontend" / "dist"],
    }
]
DATABASES = {}
USE_TZ = True
TIME_ZONE = "UTC"
STATIC_URL = "/assets/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STATICFILES_DIRS = (
    [BASE_DIR / "frontend" / "dist" / "assets"]
    if (BASE_DIR / "frontend" / "dist" / "assets").exists()
    else []
)
STORAGES = {
    "staticfiles": {
        "BACKEND": (
            "django.contrib.staticfiles.storage.StaticFilesStorage"
            if os.getenv("VERCEL_ENV")
            else "whitenoise.storage.CompressedStaticFilesStorage"
        )
    }
}
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "weatherwise",
        "OPTIONS": {"MAX_ENTRIES": 4000},
    }
}
DATA_UPLOAD_MAX_MEMORY_SIZE = 16_384
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_HSTS_SECONDS = 31_536_000 if IS_HOSTED else 0
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
X_FRAME_OPTIONS = "DENY"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": "INFO"},
}
