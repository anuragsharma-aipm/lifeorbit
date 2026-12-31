"""One implementation of list, create, update and delete for simple personal records.

It checks that every referenced record belongs to the same person, which is where isolation bugs usually hide.
"""

import uuid
from collections.abc import Callable
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, create_model
from sqlalchemy import inspect

from .. import models as m
from .deps import Ctx, Me
from .errors import ApiError

REFS: dict[str, type[m.Owned]] = {
    "dimension_id": m.Dimension,
    "goal_id": m.Goal,
    "parent_id": m.Goal,
    "habit_id": m.Habit,
    "provider_id": m.AIProvider,
    "agent_id": m.Agent,
}
HIDDEN = {"user_id", "api_key", "token_hash"}


def out_schema(model: type, *hide: str) -> type[BaseModel]:
    """A response model made from the table, so the OpenAPI document always matches the database."""
    fields: dict[str, Any] = {}
    for col in inspect(model).columns:
        if col.key in HIDDEN or col.key in hide:
            continue
        try:
            py: Any = col.type.python_type
        except NotImplementedError:
            py = Any
        if py in (dict, list):
            py = Any
        fields[col.key] = (py | None if col.nullable and py is not Any else py, ...)
    return create_model(f"{model.__name__}Out", __config__=ConfigDict(from_attributes=True), **fields)


def check_refs(me: Ctx, data: dict[str, Any]) -> None:
    for field, target in REFS.items():
        if data.get(field) is not None:
            me.owned(target, data[field])


def apply(me: Ctx, row: Any, data: dict[str, Any]) -> None:
    check_refs(me, data)
    for k, v in data.items():
        setattr(row, k, v)


def crud(
    model: type[m.Owned],
    schema: type[BaseModel],
    path: str,
    tag: str,
    order: Any,
    prepare: Callable[[Ctx, dict[str, Any], Any], None] | None = None,
) -> APIRouter:
    r = APIRouter(prefix=path, tags=[tag])
    out = out_schema(model)
    nullable = {c.key for c in inspect(model).columns if c.nullable}

    @r.get("", response_model=list[out], name=f"List {tag}")  # type: ignore[valid-type]
    def list_(me: Me) -> Any:
        return me.all(model, order=order, limit=2000)

    @r.post("", response_model=out, status_code=201, name=f"Create {tag}")
    def create(me: Me, body: schema) -> Any:  # type: ignore[valid-type]
        data = body.model_dump()  # type: ignore[attr-defined]
        row = model(user_id=me.user.id)
        if prepare:
            prepare(me, data, None)
        apply(me, row, data)
        me.db.add(row)
        me.db.commit()
        return row

    @r.patch("/{id}", response_model=out, name=f"Update {tag}")
    def update(me: Me, id: uuid.UUID, body: dict[str, Any]) -> Any:
        row = me.owned(model, id)
        merged = {k: getattr(row, k) for k in schema.model_fields}
        unknown = set(body) - set(merged)
        if unknown:
            raise ApiError(422, "unknown_field", field=sorted(unknown)[0])
        # Validate the whole record, so that a partial change cannot create an impossible one.
        checked = schema.model_validate({**merged, **body}).model_dump()
        data = {k: checked[k] for k in body if checked[k] is not None or k in nullable}
        if prepare:
            prepare(me, data, row)
        apply(me, row, data)
        me.db.commit()
        return row

    @r.delete("/{id}", status_code=204, name=f"Delete {tag}")
    def delete(me: Me, id: uuid.UUID) -> None:
        me.db.delete(me.owned(model, id))
        me.db.commit()

    return r
