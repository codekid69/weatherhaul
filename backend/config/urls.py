from django.urls import path

from planner import views

urlpatterns = [
    path("api/places", views.search_places),
    path("api/plan", views.plan),
]
