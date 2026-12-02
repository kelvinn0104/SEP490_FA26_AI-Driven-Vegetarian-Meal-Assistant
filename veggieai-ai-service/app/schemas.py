from typing import Literal
from pydantic import BaseModel, Field, ConfigDict

Category = Literal[
    "nutrition_misinformation", "non_vegan", "spam", "offensive",
    "adult", "violence", "other"
]
RiskLevel = Literal["safe", "warning", "danger"]
SuggestedAction = Literal["approve", "review", "reject"]

class IngredientInput(BaseModel):
    model_config = ConfigDict(extra="ignore")
    name: str = Field(min_length=1, max_length=200)
    quantity: str | None = Field(default=None, max_length=100)

class ModerationRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    postType: Literal["blog", "video"] = "blog"
    title: str = Field(min_length=1, max_length=200)
    content: str | None = Field(default=None, max_length=20000)
    videoSummary: str | None = Field(default=None, max_length=5000)
    recipeIngredients: list[IngredientInput] = Field(default_factory=list, max_length=100)

class Highlight(BaseModel):
    quote: str = Field(min_length=1, max_length=1000)
    category: Category
    reason: str = Field(min_length=1, max_length=1000)

class ModerationResult(BaseModel):
    riskLevel: RiskLevel
    score: int = Field(ge=0, le=100)
    confidence: float = Field(ge=0, le=1)
    categories: list[Category]
    summary: str = Field(min_length=1, max_length=1000)
    highlights: list[Highlight] = Field(default_factory=list, max_length=20)
    suggestedAction: SuggestedAction