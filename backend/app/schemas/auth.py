import uuid
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class GoogleAuthRequest(BaseModel):
    """
    Payload sent from client containing the Google OAuth ID token.
    """
    token: str = Field(..., min_length=1, max_length=4096)


class EmailLoginRequest(BaseModel):
    """
    Payload sent from client for institutional email and password sign-in or sign-up.
    """
    email: str = Field(..., max_length=254)
    password: str = Field(..., max_length=128)
    full_name: Optional[str] = Field(default=None, max_length=255)


class UserResponse(BaseModel):
    """
    Standard serialized representation of an authenticated User.
    """
    id: Optional[uuid.UUID] = None
    email: str
    role: str
    full_name: Optional[str] = None
    avatar_url: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class TokenResponse(BaseModel):
    """
    Authentication response with signed JWT and user identity.
    """
    access_token: str
    token_type: str = "bearer"
    user: UserResponse
