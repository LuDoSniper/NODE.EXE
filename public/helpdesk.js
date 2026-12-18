const errorBox = document.querySelector("#error");
const ticketId = document.querySelector("main").dataset.id;
const api = "/api/tickets";

async function send(path, method, data, button, form) {
    if (button?.disabled) return;

    errorBox.textContent = "";
    if (button) button.disabled = true;

    try {
        const response = await fetch(api + path, {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
        });

        if (response.status === 401) return location.replace("/login");

        const result = await response.json();

        if (!response.ok) {
            errorBox.textContent = result.message || result.error || "Erreur de saisie";
            return;
        }

        if (path === "") return location.assign("/tickets/" + result.publicId);

        form?.reset();
        location.reload();
    } catch {
        errorBox.textContent = "Envoi impossible. Vérifie ta connexion.";
    } finally {
        if (button) button.disabled = false;
    }
}

document.addEventListener("submit", event => {
    const form = event.target;
    if (!["create", "comment"].includes(form.id)) return;

    event.preventDefault();

    const path = form.id === "create" ? "" : "/" + ticketId + "/comments";
    send(path, "POST", Object.fromEntries(new FormData(form)), event.submitter, form);
});

document.addEventListener("click", event => {
    const status = event.target.dataset.status;
    if (status) send("/" + ticketId, "PATCH", { status }, event.target);
});
