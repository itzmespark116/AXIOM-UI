async function loadWelcome() {
  const welcome = document.getElementById("welcome-message");

  console.log("Welcome element:", welcome);

  if (!welcome) return;

  try {
    const [statsResponse, messagesResponse] = await Promise.all([
      fetch("resources/data/states.json"),
      fetch("resources/data/user-messages.json"),
    ]);

    console.log("States response:", statsResponse.status);
    console.log("Messages response:", messagesResponse.status);

    if (!statsResponse.ok || !messagesResponse.ok) {
      throw new Error("Failed to fetch JSON files.");
    }

    const stats = await statsResponse.json();
    const messages = await messagesResponse.json();

    console.log("Stats:", stats);
    console.log("Messages:", messages);

    const username = stats.states?.username;
    const message = messages["user-messages"]?.["welcome-message"];

    console.log("Username:", username);
    console.log("Message:", message);

    if (!username || !message) {
      throw new Error("Username or welcome message is missing.");
    }

    welcome.innerHTML = `
            <h2>${message} <label>${username}</label></h2>
        `;
  } catch (error) {
    console.error("Welcome printer error:", error);
  }
}

document.addEventListener("DOMContentLoaded", loadWelcome);
