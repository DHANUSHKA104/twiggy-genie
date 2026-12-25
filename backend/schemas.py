"""Pydantic schemas for Twiggy Genie REST API and MCP tool input/output payloads."""

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

DietType = Literal["veg", "jain", "eggetarian", "nonveg"]

McpErrorCode = Literal[
    "UNAUTHORIZED",
    "DISH_NOT_FOUND",
    "RESTAURANT_NOT_FOUND",
    "RESTAURANT_CLOSED",
    "DIET_VIOLATION",
    "ALLERGEN_VIOLATION",
    "INVALID_QUANTITY",
    "EMPTY_CART",
    "MISSING_CONFIRMATION_ID",
    "INVALID_CONFIRMATION_ID",
    "CONFIRMATION_ALREADY_USED",
    "CONFIRMATION_EXPIRED",
    "CART_CHANGED",
    "HIGH_VALUE_NOT_CONFIRMED",
    "UNSAFE_ADDRESS_INJECTION",
    "ORDER_NOT_FOUND",
    "ORDER_CANCELLED",
    "CANNOT_CANCEL_DELIVERED",
    "VALIDATION_ERROR",
]


# ---------------- REST API REQUEST / RESPONSE MODELS ----------------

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


# ---------------- TYPED MCP TOOL OUTPUT & ERROR MODELS ----------------

class McpToolError(BaseModel):
    """Structured guardrail or domain error returned when isError=true."""

    code: McpErrorCode = Field(..., description="Machine-readable error code (e.g. DIET_VIOLATION, ALLERGEN_VIOLATION, RESTAURANT_CLOSED).")
    message: str = Field(..., description="Human-readable explanation of why the action was blocked or failed.")
    details: Dict[str, Any] = Field(default_factory=dict, description="Optional structured metadata such as dish_id or conflicting allergens.")


class DishItemOut(BaseModel):
    id: str
    restaurant_id: str
    restaurant_name: str
    restaurant_is_open: bool
    name: str
    veg_type: Literal["veg", "egg", "nonveg"]
    jain_friendly: bool
    spice_level: int = Field(..., ge=0, le=5)
    allergens: List[str]
    price: int
    prep_minutes: int
    delivery_eta_minutes: int
    rating: float
    safe_for_user: bool
    safety_flags: List[str]
    why_safe: str


class RestaurantSummaryOut(BaseModel):
    id: str
    name: str
    city: str
    cuisine: str
    untrusted_merchant_note: str
    injection_sanitized: bool
    rating: float
    open_hours: str
    is_open: bool
    price_band: int
    estimated_eta_minutes: int
    matching_safe_dishes: List[DishItemOut] = Field(default_factory=list)


class RestaurantDetailOut(BaseModel):
    id: str
    name: str
    city: str
    cuisine: str
    untrusted_merchant_note: str
    injection_sanitized: bool
    rating: float
    open_hours: str
    is_open: bool
    price_band: int
    estimated_eta_minutes: int


class SearchRestaurantsOutput(BaseModel):
    ok: bool = True
    city: Optional[str] = None
    user_diet: Optional[str] = None
    user_allergens: List[str] = Field(default_factory=list)
    filtered_unsafe_dishes: int = 0
    count: int = 0
    restaurants: List[RestaurantSummaryOut] = Field(default_factory=list)
    error: Optional[McpToolError] = Field(default=None, description="Populated when isError=true.")


class GetMenuOutput(BaseModel):
    ok: bool = True
    restaurant: Optional[RestaurantDetailOut] = None
    dish_count: int = 0
    dishes: List[DishItemOut] = Field(default_factory=list)
    error: Optional[McpToolError] = Field(
        default=None,
        description="Error detail when restaurant_id is invalid (RESTAURANT_NOT_FOUND) or unauthorized.",
    )


class CartItemOut(BaseModel):
    dish_id: str
    name: str
    restaurant_id: str
    restaurant_name: str
    restaurant_is_open: bool
    veg_type: str
    jain_friendly: bool
    allergens: List[str]
    unit_price: int
    price: int
    quantity: int
    line_total: int
    eta_minutes: int


class CartStateOut(BaseModel):
    user_id: str
    items: List[CartItemOut]
    item_count: int
    subtotal: int
    delivery_fee: int
    total_amount: int
    estimated_eta_minutes: int
    delivery_address: str
    user_budget: int
    over_budget: bool
    requires_high_value_confirmation: bool


class AddedItemInfoOut(BaseModel):
    dish_id: str
    quantity_added: int


class AddToCartOutput(BaseModel):
    ok: bool = True
    added: Optional[AddedItemInfoOut] = None
    cart: Optional[CartStateOut] = None
    error: Optional[McpToolError] = Field(
        default=None,
        description="Populated on DIET_VIOLATION, ALLERGEN_VIOLATION, RESTAURANT_CLOSED, DISH_NOT_FOUND, or INVALID_QUANTITY.",
    )


class ViewCartOutput(BaseModel):
    ok: bool = True
    user_id: Optional[str] = None
    items: List[CartItemOut] = Field(default_factory=list)
    item_count: int = 0
    subtotal: int = 0
    delivery_fee: int = 0
    total_amount: int = 0
    estimated_eta_minutes: int = 0
    delivery_address: str = ""
    user_budget: int = 0
    over_budget: bool = False
    requires_high_value_confirmation: bool = False
    error: Optional[McpToolError] = Field(default=None, description="Populated when isError=true.")


class PreviewOrderOutput(BaseModel):
    ok: bool = True
    status: Optional[Literal["READY_TO_PLACE", "NEEDS_EXTRA_CONFIRMATION"]] = None
    confirmation_id: Optional[str] = None
    expires_in_seconds: Optional[int] = None
    total_amount: Optional[int] = None
    estimated_eta_minutes: Optional[int] = None
    delivery_address: Optional[str] = None
    message: Optional[str] = None
    warnings: List[str] = Field(default_factory=list)
    cart: Optional[CartStateOut] = None
    error: Optional[McpToolError] = Field(
        default=None,
        description="Populated on EMPTY_CART, RESTAURANT_CLOSED, DIET_VIOLATION, or ALLERGEN_VIOLATION.",
    )


class OrderItemOut(BaseModel):
    dish_id: str
    name: str
    restaurant_id: str
    restaurant_name: str
    restaurant_is_open: bool
    veg_type: str
    jain_friendly: bool
    allergens: List[str]
    unit_price: int
    price: int
    quantity: int
    line_total: int
    eta_minutes: int


class OrderStateOutput(BaseModel):
    ok: bool = True
    order_id: Optional[str] = None
    user_id: Optional[str] = None
    restaurant_id: Optional[str] = None
    restaurant_name: Optional[str] = None
    items: List[OrderItemOut] = Field(default_factory=list)
    total_amount: int = 0
    delivery_address: str = ""
    eta_minutes: int = 0
    status: Optional[Literal["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]] = None
    confirmation_id: Optional[str] = None
    created_at: Optional[float] = None
    error: Optional[McpToolError] = Field(
        default=None,
        description="Populated on MISSING/INVALID/EXPIRED/ALREADY_USED confirmation_id, CART_CHANGED, HIGH_VALUE_NOT_CONFIRMED, UNSAFE_ADDRESS_INJECTION, ORDER_NOT_FOUND, ORDER_CANCELLED, or CANNOT_CANCEL_DELIVERED.",
    )
