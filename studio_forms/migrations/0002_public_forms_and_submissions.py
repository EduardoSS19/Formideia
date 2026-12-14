from uuid import uuid4

import django.db.models.deletion
from django.db import migrations, models


def fill_public_ids(apps, schema_editor):
    FormTemplate = apps.get_model("studio_forms", "FormTemplate")
    for item in FormTemplate.objects.filter(public_id__isnull=True):
        item.public_id = uuid4()
        item.save(update_fields=["public_id"])


class Migration(migrations.Migration):
    dependencies = [("studio_forms", "0001_initial")]

    operations = [
        migrations.AddField(
            model_name="formtemplate",
            name="is_published",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="formtemplate",
            name="recipients",
            field=models.JSONField(blank=True, default=list),
        ),
        migrations.AddField(
            model_name="formtemplate",
            name="public_id",
            field=models.UUIDField(blank=True, editable=False, null=True, unique=True),
        ),
        migrations.RunPython(fill_public_ids, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="formtemplate",
            name="public_id",
            field=models.UUIDField(default=uuid4, editable=False, unique=True),
        ),
        migrations.CreateModel(
            name="FormSubmission",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("payload", models.JSONField(default=list)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("form", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="submissions", to="studio_forms.formtemplate")),
            ],
            options={
                "ordering": ("-created_at", "-pk"),
                "indexes": [models.Index(fields=["form", "-created_at"], name="studio_form_submission_idx")],
            },
        ),
    ]
