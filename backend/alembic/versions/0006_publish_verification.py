"""Keep a durable record of a LinkedIn publish attempt before sending it."""
import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("posts", sa.Column("publish_started_at", sa.DateTime(timezone=True), nullable=True))


def downgrade():
    op.drop_column("posts", "publish_started_at")
