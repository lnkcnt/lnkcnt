import ky from "ky";

/**
 * Delete a URL based on Management Page ID.
 * @param id Management Page ID
 * @returns true when success, false when failed.
 */
export async function DeleteURL(id: string): Promise<boolean> {
    try {
        await ky.post("/api/url/delete", {
            body: JSON.stringify({ id }),
            headers: { "Content-Type": "application/json" },
        });
        return true;
    } catch {
        return false;
    }
}
