import { render, screen, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { apiRequest } from "@/helpers/apiRequest";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));

const respond = (status: number, body: unknown) => ({
  ok: status < 400,
  status,
  json: async () => body,
});
const Status = () => <p>{useAuth().user?.username ?? "Logged out"}</p>;

describe("session expiry", () => {
  const originalFetch = global.fetch;
  const fetchMock = jest.fn();

  beforeEach(async () => {
    global.fetch = fetchMock;
    fetchMock.mockResolvedValueOnce(
      respond(200, { data: { user: { id: "u1", username: "tester", email: "t@example.com" } } })
    );
    render(<AuthProvider><Status /></AuthProvider>);
    await screen.findByText("tester");
  });
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("logs the user out when the server rejects their session", async () => {
    fetchMock.mockResolvedValueOnce(respond(401, { success: false, error: "Authentication required" }));
    await act(async () => {
      await expect(apiRequest("/api/reviews")).rejects.toThrow("Authentication required");
    });

    expect(screen.getByText("Logged out")).toBeInTheDocument();
  });

  it("keeps the user logged in after other errors", async () => {
    fetchMock.mockResolvedValueOnce(respond(403, { success: false, error: "Unauthorized" }));
    await act(async () => {
      await expect(apiRequest("/api/reviews")).rejects.toThrow("Unauthorized");
    });

    expect(screen.getByText("tester")).toBeInTheDocument();
  });
});
