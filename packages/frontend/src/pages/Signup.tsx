import { FormEvent, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuthStore } from "../store/authStore";
import { AuthLayout } from "../components/AuthLayout";

export function Signup() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const signup = useAuthStore((s) => s.signup);
  const navigate = useNavigate();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await signup(email, password);
      navigate("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Signup failed");
    }
  }

  return (
    <AuthLayout title="Create your account" subtitle="Upload images and get AI-generated captions, labels, and safety checks">
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
        <input placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input
          placeholder="Password (min 8 chars)"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={8}
        />
        {error && <p className="error-text">{error}</p>}
        <button type="submit">Sign up</button>
      </form>
      <p style={{ textAlign: "center", marginTop: "var(--space-4)", marginBottom: 0 }}>
        Have an account? <Link to="/login">Log in</Link>
      </p>
    </AuthLayout>
  );
}
