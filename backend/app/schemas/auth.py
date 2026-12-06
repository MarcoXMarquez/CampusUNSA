import uuid
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field, model_validator


class GoogleAuthRequest(BaseModel):
    """
    Payload sent from client containing either a Google OAuth ID token
    or a single-use OAuth 2.0 authorization code to exchange for an ID token.
    """
    token: Optional[str] = Field(default=None, min_length=1, max_length=4096)
    code: Optional[str] = Field(default=None, min_length=1, max_length=2048)
    redirect_uri: Optional[str] = Field(default="postmessage", min_length=1, max_length=512)

    @model_validator(mode="after")
    def validate_token_or_code(self) -> "GoogleAuthRequest":
        if not self.token and not self.code:
            raise ValueError("Either 'token' or 'code' must be provided")
        return self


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


class UpdateProfileRequest(BaseModel):
    """
    Payload sent by an authenticated user to update visible profile attributes.
    """
    full_name: Optional[str] = Field(default=None, max_length=255)
    username: Optional[str] = Field(default=None, max_length=33)
    avatar_url: Optional[str] = Field(default=None, max_length=100_000)


class ChangePasswordRequest(BaseModel):
    """
    Payload sent by an authenticated user to set or update their account password.
    """
    current_password: Optional[str] = Field(default=None, max_length=128)
    new_password: str = Field(..., min_length=8, max_length=128)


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
