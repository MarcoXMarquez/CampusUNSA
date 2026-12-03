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
    Payload sent from client for institutional email or username and password sign-in.
    """
    email: Optional[str] = Field(default=None, max_length=254)
    identifier: Optional[str] = Field(default=None, max_length=254)
    password: str = Field(..., max_length=128)
    full_name: Optional[str] = Field(default=None, max_length=255)


class SetCredentialsRequest(BaseModel):
    """
    Payload sent by a Google-verified user to bind a unique username and password
    for direct credential sign-in.
    """
    username: str = Field(..., min_length=3, max_length=32)
    password: str = Field(..., min_length=8, max_length=128)


class UserResponse(BaseModel):
    """
    Standard serialized representation of an authenticated User.
    """
    id: Optional[uuid.UUID] = None
    email: str
    role: str
    username: Optional[str] = None
    has_password: bool = False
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
