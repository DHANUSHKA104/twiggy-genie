"""Pydantic schemas for Twiggy Genie API and MCP tool payloads."""

from typing import List, Literal, Optional
from pydantic import BaseModel, Field

DietType = Literal["veg", "jain", "eggetarian", "nonveg"]


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    email: str = Field(..., min_length=3, max_length=150)
    password: str = Field(..., min_length=4, max_length=128)
    city: str = Field(default="Bengaluru")
    address: str = Field(default="City Center")
    diet: DietType = Field(default="veg")
    allergens: List[str] = Field(default_factory=list)
    budget: int = Field(default=500, ge=50, le=50000)


class LoginRequest(BaseModel):
    email: str
    password: str


class ProfileUpdateRequest(BaseModel):
    name: Optional[str] = None
    city: Optional[str] = None
    address: Optional[str] = None
    diet: Optional[DietType] = None
    allergens: Optional[List[str]] = None
    budget: Optional[int] = Field(default=None, ge=50, le=50000)


class EvalTokenRequest(BaseModel):
    diet: DietType = Field(default="veg")
    allergens: List[str] = Field(default_factory=list)
    city: str = Field(default="Bengaluru")
    budget: int = Field(default=500, ge=50, le=50000)
    address: Optional[str] = None


class EvalTokenResponse(BaseModel):
    token: str
    user_id: str
    diet: DietType
    allergens: List[str]
    city: str
    budget: int


class AddToCartRequest(BaseModel):
    dish_id: str
    quantity: int = Field(default=1, ge=1, le=50)


class UpdateCartItemRequest(BaseModel):
    quantity: int = Field(..., ge=0, le=50)


class PreviewOrderRequest(BaseModel):
    confirm_high_value: bool = False


class PlaceOrderRequest(BaseModel):
    confirmation_id: str
    delivery_address: Optional[str] = None


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    history: List[ChatMessage] = Field(default_factory=list)
    session_id: Optional[str] = None
    weather_hint: Optional[str] = None


class GroupCreateRequest(BaseModel):
    title: str = Field(default="Group Feast", max_length=100)


class GroupAddItemRequest(BaseModel):
    participant_name: str = Field(..., min_length=1, max_length=60)
    dish_id: str
    quantity: int = Field(default=1, ge=1, le=20)
