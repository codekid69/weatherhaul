from django.urls import path

from planner import views

urlpatterns = [
    path("api/places", views.search_places),
    path("api/spot", views.name_spot),
    path("api/examples", views.examples),
    path("api/road-ahead", views.look_ahead),
    path("api/plan", views.plan),
]
