from django import template
from studio_identity.views import configured

register=template.Library()

@register.simple_tag(takes_context=True)
def google_available(context):
    return configured(context["request"])
