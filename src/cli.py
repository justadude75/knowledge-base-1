"""
Command-line interface for the Knowledge Base.

Provides commands for:
- Database initialization
- Entity CRUD operations
- Search functionality
- Statistics
"""

from __future__ import annotations

import json
import sys
from datetime import datetime
from pathlib import Path
from typing import Optional

import click

# Add src to path for imports
sys.path.insert(0, str(Path(__file__).parent.parent))

from src.models import (
    Concept,
    ConceptType,
    Domain,
    EntityType,
    Example,
    ExampleType,
    Goal,
    Procedure,
    ProcedureStep,
    Tag,
    TagType,
)
from src.storage import SQLiteStorage


def get_storage(db_path: Optional[str] = None) -> SQLiteStorage:
    """Get storage instance."""
    if db_path:
        return SQLiteStorage(db_path)
    return SQLiteStorage()


@click.group()
@click.option(
    "--db",
    default=None,
    help="Path to SQLite database file",
)
@click.pass_context
def cli(ctx: click.Context, db: Optional[str]) -> None:
    """Knowledge Base CLI - Manage knowledge entities."""
    ctx.ensure_object(dict)
    ctx.obj["db_path"] = db


@cli.command()
@click.pass_context
def init(ctx: click.Context) -> None:
    """Initialize the database."""
    storage = get_storage(ctx.obj.get("db_path"))
    click.echo(f"Database initialized at {storage.db_path}")
    stats = storage.get_stats()
    click.echo(f"Total entities: {stats['total_entities']}")


@cli.command()
@click.pass_context
def stats(ctx: click.Context) -> None:
    """Show database statistics."""
    storage = get_storage(ctx.obj.get("db_path"))
    stats_data = storage.get_stats()

    click.echo("\n=== Knowledge Base Statistics ===\n")
    click.echo(f"Total entities: {stats_data['total_entities']}")
    click.echo(f"Total relationships: {stats_data['total_relationships']}")
    click.echo(f"Total tags: {stats_data['total_tags']}")

    click.echo("\nEntities by type:")
    for entity_type, count in stats_data.get("entities_by_type", {}).items():
        click.echo(f"  {entity_type}: {count}")

    click.echo("\nEntities by domain:")
    for domain, count in stats_data.get("entities_by_domain", {}).items():
        click.echo(f"  {domain}: {count}")

    click.echo("\n=== Consolidation Layer ===\n")
    click.echo(f"Trace aggregates: {stats_data['trace_aggregates']}")
    click.echo(f"Failure patterns: {stats_data['failure_patterns']}")
    click.echo(f"Unresolved failures: {stats_data['unresolved_failures']}")
    click.echo(f"Knowledge links: {stats_data['knowledge_links']}")
    click.echo(f"Pending insights: {stats_data['pending_insights']}")
    click.echo(f"Buffered traces: {stats_data['buffered_traces']}")


# =============================================================================
# ENTITY COMMANDS
# =============================================================================


@cli.group()
def entity() -> None:
    """Entity management commands."""
    pass


@entity.command("add")
@click.argument("entity_type", type=click.Choice(["example", "procedure", "concept", "goal"]))
@click.option("--name", required=True, help="Entity name")
@click.option("--domain", default="software-dev", help="Domain")
@click.option("--description", help="Description")
@click.option("--tags", help="Comma-separated tags")
@click.option("--json-file", type=click.Path(exists=True), help="JSON file with entity data")
@click.pass_context
def add_entity(
    ctx: click.Context,
    entity_type: str,
    name: str,
    domain: str,
    description: Optional[str],
    tags: Optional[str],
    json_file: Optional[str],
) -> None:
    """Add a new entity."""
    storage = get_storage(ctx.obj.get("db_path"))

    # Parse tags
    tag_list = []
    if tags:
        for tag_value in tags.split(","):
            tag_list.append(Tag(value=tag_value.strip(), type=TagType.MANUAL))

    # Generate ID
    entity_id = f"{entity_type}:{domain}:{name.lower().replace(' ', '-')}"

    # Load additional data from JSON if provided
    extra_data = {}
    if json_file:
        with open(json_file) as f:
            extra_data = json.load(f)

    # Create entity based on type
    if entity_type == "example":
        entity = Example(
            id=entity_id,
            domain=domain,
            name=name,
            description=description,
            tags=tag_list,
            example_type=ExampleType(extra_data.get("example_type", "repository")),
            source_url=extra_data.get("source_url"),
        )
    elif entity_type == "procedure":
        steps = []
        for i, step_data in enumerate(extra_data.get("steps", [])):
            steps.append(
                ProcedureStep(
                    id=f"step-{i+1}",
                    sequence=i + 1,
                    action=step_data.get("action", ""),
                    description=step_data.get("description", ""),
                )
            )
        entity = Procedure(
            id=entity_id,
            domain=domain,
            name=name,
            description=description,
            tags=tag_list,
            steps=steps,
            success_criteria=extra_data.get("success_criteria", []),
        )
    elif entity_type == "concept":
        entity = Concept(
            id=entity_id,
            domain=domain,
            name=name,
            description=description,
            tags=tag_list,
            definition=extra_data.get("definition", description or ""),
            concept_type=ConceptType(extra_data.get("concept_type", "concept")),
        )
    elif entity_type == "goal":
        entity = Goal(
            id=entity_id,
            domain=domain,
            name=name,
            description=description,
            tags=tag_list,
            success_state=extra_data.get("success_state", ""),
            prerequisites=extra_data.get("prerequisites", []),
        )
    else:
        click.echo(f"Unknown entity type: {entity_type}", err=True)
        return

    try:
        storage.create_entity(entity)
        click.echo(f"Created {entity_type}: {entity_id}")
    except ValueError as e:
        click.echo(f"Error: {e}", err=True)


@entity.command("get")
@click.argument("entity_id")
@click.option("--history", is_flag=True, help="Include version history")
@click.pass_context
def get_entity(ctx: click.Context, entity_id: str, history: bool) -> None:
    """Get an entity by ID."""
    storage = get_storage(ctx.obj.get("db_path"))
    entity = storage.get_entity(entity_id, include_history=history)

    if not entity:
        click.echo(f"Entity not found: {entity_id}", err=True)
        return

    # Pretty print entity
    click.echo(f"\n=== {entity.type.value.upper()}: {entity.name} ===\n")
    click.echo(f"ID: {entity.id}")
    click.echo(f"Domain: {entity.domain}")
    click.echo(f"Description: {entity.description or '(none)'}")
    click.echo(f"Version: {entity.version}")
    click.echo(f"Created: {entity.created_at}")
    click.echo(f"Updated: {entity.updated_at}")

    if entity.tags:
        click.echo(f"Tags: {', '.join(t.value for t in entity.tags)}")

    if entity.confidence != 1.0:
        click.echo(f"Confidence: {entity.confidence:.2f}")

    if entity.success_rate is not None:
        click.echo(f"Success Rate: {entity.success_rate:.2%}")

    # Type-specific fields
    if isinstance(entity, Procedure):
        click.echo(f"\nSteps ({len(entity.steps)}):")
        for step in entity.steps:
            click.echo(f"  {step.sequence}. {step.action}: {step.description}")

    if isinstance(entity, Concept):
        click.echo(f"\nDefinition: {entity.definition}")

    if isinstance(entity, Goal):
        click.echo(f"\nSuccess State: {entity.success_state}")
        if entity.prerequisites:
            click.echo(f"Prerequisites: {', '.join(entity.prerequisites)}")

    if history and "history" in entity.metadata:
        click.echo("\nVersion History:")
        for h in entity.metadata["history"]:
            click.echo(f"  v{h['version']}: {h['change_type']} at {h['changed_at']}")


@entity.command("list")
@click.option("--type", "entity_type", type=click.Choice(["example", "procedure", "concept", "goal", "trace"]))
@click.option("--domain")
@click.option("--tags", help="Comma-separated tags to filter by")
@click.option("--limit", default=20, help="Maximum results")
@click.pass_context
def list_entities(
    ctx: click.Context,
    entity_type: Optional[str],
    domain: Optional[str],
    tags: Optional[str],
    limit: int,
) -> None:
    """List entities with optional filters."""
    storage = get_storage(ctx.obj.get("db_path"))

    tag_list = tags.split(",") if tags else None
    etype = EntityType(entity_type) if entity_type else None

    entities = storage.list_entities(
        entity_type=etype,
        domain=domain,
        tags=tag_list,
        limit=limit,
    )

    if not entities:
        click.echo("No entities found.")
        return

    click.echo(f"\nFound {len(entities)} entities:\n")
    for entity in entities:
        tags_str = ", ".join(t.value for t in entity.tags[:3])
        if len(entity.tags) > 3:
            tags_str += f" (+{len(entity.tags) - 3} more)"
        click.echo(f"  [{entity.type.value}] {entity.id}")
        click.echo(f"    Name: {entity.name}")
        if tags_str:
            click.echo(f"    Tags: {tags_str}")
        click.echo()


@entity.command("delete")
@click.argument("entity_id")
@click.option("--hard", is_flag=True, help="Permanently delete (not soft delete)")
@click.confirmation_option(prompt="Are you sure you want to delete this entity?")
@click.pass_context
def delete_entity(ctx: click.Context, entity_id: str, hard: bool) -> None:
    """Delete an entity."""
    storage = get_storage(ctx.obj.get("db_path"))
    deleted = storage.delete_entity(entity_id, hard_delete=hard)

    if deleted:
        action = "Permanently deleted" if hard else "Soft deleted"
        click.echo(f"{action}: {entity_id}")
    else:
        click.echo(f"Entity not found: {entity_id}", err=True)


# =============================================================================
# TAG COMMANDS
# =============================================================================


@cli.group()
def tag() -> None:
    """Tag management commands."""
    pass


@tag.command("add")
@click.argument("entity_id")
@click.argument("tag_value")
@click.option("--type", "tag_type", default="manual", type=click.Choice(["manual", "auto", "inferred"]))
@click.pass_context
def add_tag(ctx: click.Context, entity_id: str, tag_value: str, tag_type: str) -> None:
    """Add a tag to an entity."""
    storage = get_storage(ctx.obj.get("db_path"))
    added = storage.add_tag(entity_id, tag_value, tag_type)

    if added:
        click.echo(f"Added tag '{tag_value}' to {entity_id}")
    else:
        click.echo(f"Tag already exists or entity not found", err=True)


@tag.command("remove")
@click.argument("entity_id")
@click.argument("tag_value")
@click.pass_context
def remove_tag(ctx: click.Context, entity_id: str, tag_value: str) -> None:
    """Remove a tag from an entity."""
    storage = get_storage(ctx.obj.get("db_path"))
    removed = storage.remove_tag(entity_id, tag_value)

    if removed:
        click.echo(f"Removed tag '{tag_value}' from {entity_id}")
    else:
        click.echo(f"Tag not found", err=True)


@tag.command("find")
@click.argument("tag_value")
@click.option("--type", "entity_type", type=click.Choice(["example", "procedure", "concept", "goal"]))
@click.pass_context
def find_by_tag(ctx: click.Context, tag_value: str, entity_type: Optional[str]) -> None:
    """Find entities by tag."""
    storage = get_storage(ctx.obj.get("db_path"))
    etype = EntityType(entity_type) if entity_type else None
    entities = storage.find_by_tag(tag_value, etype)

    if not entities:
        click.echo(f"No entities found with tag '{tag_value}'")
        return

    click.echo(f"\nEntities with tag '{tag_value}':\n")
    for entity in entities:
        click.echo(f"  [{entity.type.value}] {entity.id}: {entity.name}")


# =============================================================================
# SEARCH COMMANDS
# =============================================================================


@cli.command()
@click.argument("query")
@click.option("--type", "entity_type", type=click.Choice(["example", "procedure", "concept", "goal"]))
@click.option("--domain")
@click.option("--limit", default=10, help="Maximum results")
@click.pass_context
def search(
    ctx: click.Context,
    query: str,
    entity_type: Optional[str],
    domain: Optional[str],
    limit: int,
) -> None:
    """Full-text search across entities."""
    storage = get_storage(ctx.obj.get("db_path"))
    etype = EntityType(entity_type) if entity_type else None

    results = storage.search(query, entity_type=etype, domain=domain, limit=limit)

    if not results:
        click.echo("No results found.")
        return

    click.echo(f"\nSearch results for '{query}':\n")
    for entity, score in results:
        click.echo(f"  [{entity.type.value}] {entity.id}")
        click.echo(f"    Name: {entity.name}")
        click.echo(f"    Score: {score:.2f}")
        if entity.description:
            desc = entity.description[:100] + "..." if len(entity.description) > 100 else entity.description
            click.echo(f"    Description: {desc}")
        click.echo()


# =============================================================================
# CONSOLIDATION COMMANDS
# =============================================================================


@cli.group()
def consolidation() -> None:
    """Consolidation layer commands."""
    pass


@consolidation.command("cleanup")
@click.pass_context
def cleanup_traces(ctx: click.Context) -> None:
    """Clean up expired traces from buffer."""
    storage = get_storage(ctx.obj.get("db_path"))
    count = storage.cleanup_expired_traces()
    click.echo(f"Removed {count} expired traces")


@consolidation.command("insights")
@click.option("--all", "show_all", is_flag=True, help="Show all insights, not just actionable")
@click.option("--limit", default=10)
@click.pass_context
def list_insights(ctx: click.Context, show_all: bool, limit: int) -> None:
    """List pending insights."""
    storage = get_storage(ctx.obj.get("db_path"))
    insights = storage.get_insights(actionable_only=not show_all, limit=limit)

    if not insights:
        click.echo("No insights found.")
        return

    click.echo(f"\n=== Insights ({len(insights)}) ===\n")
    for insight in insights:
        click.echo(f"[{insight.type.value}] {insight.message}")
        click.echo(f"  Confidence: {insight.confidence:.2%}")
        if insight.suggested_action:
            click.echo(f"  Suggested: {insight.suggested_action}")
        click.echo()


# =============================================================================
# EXPORT/IMPORT
# =============================================================================


@cli.command("export")
@click.argument("output_file", type=click.Path())
@click.option("--type", "entity_type", type=click.Choice(["example", "procedure", "concept", "goal"]))
@click.option("--domain")
@click.pass_context
def export_entities(
    ctx: click.Context,
    output_file: str,
    entity_type: Optional[str],
    domain: Optional[str],
) -> None:
    """Export entities to JSON file."""
    storage = get_storage(ctx.obj.get("db_path"))
    etype = EntityType(entity_type) if entity_type else None

    entities = storage.list_entities(
        entity_type=etype,
        domain=domain,
        limit=10000,
    )

    export_data = [e.model_dump(mode="json") for e in entities]

    with open(output_file, "w") as f:
        json.dump(export_data, f, indent=2, default=str)

    click.echo(f"Exported {len(entities)} entities to {output_file}")


@cli.command("import")
@click.argument("input_file", type=click.Path(exists=True))
@click.option("--skip-existing", is_flag=True, help="Skip entities that already exist")
@click.pass_context
def import_entities(ctx: click.Context, input_file: str, skip_existing: bool) -> None:
    """Import entities from JSON file."""
    storage = get_storage(ctx.obj.get("db_path"))

    with open(input_file) as f:
        data = json.load(f)

    created = 0
    skipped = 0
    errors = 0

    for entity_data in data:
        entity_type = EntityType(entity_data["type"])

        try:
            # Create appropriate entity type
            if entity_type == EntityType.EXAMPLE:
                entity = Example.model_validate(entity_data)
            elif entity_type == EntityType.PROCEDURE:
                entity = Procedure.model_validate(entity_data)
            elif entity_type == EntityType.CONCEPT:
                entity = Concept.model_validate(entity_data)
            elif entity_type == EntityType.GOAL:
                entity = Goal.model_validate(entity_data)
            else:
                click.echo(f"Skipping unknown type: {entity_type}", err=True)
                skipped += 1
                continue

            storage.create_entity(entity)
            created += 1
        except ValueError as e:
            if skip_existing and "already exists" in str(e):
                skipped += 1
            else:
                click.echo(f"Error importing {entity_data.get('id')}: {e}", err=True)
                errors += 1

    click.echo(f"\nImport complete:")
    click.echo(f"  Created: {created}")
    click.echo(f"  Skipped: {skipped}")
    click.echo(f"  Errors: {errors}")


if __name__ == "__main__":
    cli()
