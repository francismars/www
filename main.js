// Function to populate the about section
function populateAboutSection() {
  const aboutSection = document.getElementById('about');
  if (aboutSection && !aboutSection.querySelector(".about-copy") && typeof aboutContent !== "undefined") {
    aboutSection.innerHTML = `
      <h2>${aboutContent.title}</h2>
      <p class="about-copy">${aboutContent.content}</p>
    `;
  }
}

// Decode Lightning Address to LNURL-pay endpoint
function lightningAddressToLnurlpEndpoint(address) {
  const [name, domain] = address.split("@");
  return `https://${domain}/.well-known/lnurlp/${name}`;
}

// LNURL-pay contact form handler
async function handleLNURLContact(event) {
  event.preventDefault();
  const message = document.getElementById("contact-message").value;
  if (message.length > 200) {
    alert("Message too long!");
    return false;
  }

  // Get the Lightning Address from your config or input
  const lightningAddress = "francis@walletofsatoshi.com"; // <-- Replace with your Lightning Address
  const lnurlpEndpoint = lightningAddressToLnurlpEndpoint(lightningAddress);

  try {
    // Step 1: Fetch LNURL-pay parameters
    console.log("Fetching LNURL-pay parameters...");
    const res = await fetch(lnurlpEndpoint);

    if (!res.ok) {
      throw new Error(`HTTP error! status: ${res.status}`);
    }

    const lnurlp = await res.json();
    console.log("LNURL-pay response:", lnurlp);

    // Step 2: Prepare callback URL
    const amount = 3000000;
    const callbackUrl = `${
      lnurlp.callback
    }?amount=${amount}&comment=${encodeURIComponent(message)}`;
    console.log("Callback URL:", callbackUrl);

    // Step 3: Fetch invoice
    console.log("Fetching invoice...");
    const invoiceRes = await fetch(callbackUrl);

    if (!invoiceRes.ok) {
      throw new Error(`HTTP error! status: ${invoiceRes.status}`);
    }

    const invoiceData = await invoiceRes.json();
    console.log("Invoice response:", invoiceData);

    if (invoiceData.pr) {
      document.getElementById("invoice-section").style.display = "block";
      document.getElementById("invoice-string").textContent = invoiceData.pr;
      if (window.QRCode) {
        document.getElementById("invoice-qr").innerHTML = "";
        new QRCode(document.getElementById("invoice-qr"), {
          text: invoiceData.pr,
          width: 250,
          height: 250,
          colorDark: "#000000",
          colorLight: "#FFFFFF",
          correctLevel: QRCode.CorrectLevel.H,
        });
      }

      // Add event listeners for close and copy buttons
      document
        .getElementById("close-invoice")
        .addEventListener("click", function () {
          document.getElementById("invoice-section").style.display = "none";
          document.getElementById("contact-message").value = "";
        });

      document
        .getElementById("copy-invoice")
        .addEventListener("click", function () {
          const invoiceText =
            document.getElementById("invoice-string").textContent;
          navigator.clipboard
            .writeText(invoiceText)
            .then(function () {
              const copyBtn = document.getElementById("copy-invoice");
              const originalText = copyBtn.textContent;
              copyBtn.textContent = "Copied!";
              copyBtn.style.background = "#22c55e";
              setTimeout(function () {
                copyBtn.textContent = originalText;
                copyBtn.style.background = "";
              }, 2000);
            })
            .catch(function (err) {
              console.error("Failed to copy: ", err);
              alert("Failed to copy invoice. Please copy it manually.");
            });
        });

      console.log("QR code generated successfully");
    } else {
      alert("Failed to generate invoice. Please try again.");
      console.error("No invoice in response:", invoiceData);
    }
  } catch (err) {
    alert("Error contacting LNURL-pay endpoint: " + err.message);
    console.error("Error details:", err);
  }
  return false;
}

async function handleNostrZap(event) {
  event.preventDefault();
  const name = document.getElementById("contact-name").value.trim();
  const email = document.getElementById("contact-email").value.trim();
  let message = document.getElementById("contact-message").value.trim();

  let fullMessage = message;
  if (email) fullMessage = `email: ${email}\n` + fullMessage;
  if (name) fullMessage = `name: ${name}\n` + fullMessage;

  if (fullMessage.length > 200) {
    alert("Message too long! (including name/email)");
    return false;
  }

  const submitButton = event.target.querySelector("button");
  const originalButtonText = submitButton.textContent;

  submitButton.textContent = "Preparing Message...";
  submitButton.disabled = true;

  const relays = [
    "wss://relay.damus.io",
    "wss://relay.primal.net",
    "wss://relay.nostr.band/",
    "wss://relay.nostr.nu/",
  ];
  const recipientNpub =
    "npub1t5atsakzq63h45asjn3qhlpeg80nlgs6zkkgafmddyvywdufv6dqxfahcl";
  const zapAmountMilliSats = 2000 * 1000;

  try {
    const pool = new NostrTools.SimplePool();
    const { type, data: recipientHexPubkey } =
      NostrTools.nip19.decode(recipientNpub);
    if (type !== "npub") throw new Error("Invalid recipient npub.");

    console.log("Fetching recipient profile...");
    const userEvent = await pool.get(relays, {
      kinds: [0],
      authors: [recipientHexPubkey],
    });
    if (!userEvent)
      throw new Error("Recipient profile not found on specified relays.");

    const metadata = JSON.parse(userEvent.content);
    const lud16 = metadata.lud16 || metadata.lud06;
    if (!lud16)
      throw new Error("Lightning address not found in recipient profile.");

    console.log(`Found Lightning Address: ${lud16}`);
    let zapEndpoint;
    if (lud16) {
      const [name, domain] = lud16.split("@");
      zapEndpoint = `https://${domain}/.well-known/lnurlp/${name}`;
    } else {
      throw new Error(
        "No lud16 found in profile (lud06 not supported in this demo)."
      );
    }

    console.log("Zap endpoint:", zapEndpoint);

    // 2. Create the unsigned zap request event
    const unsignedZapRequest = NostrTools.nip57.makeZapRequest({
      pubkey: recipientHexPubkey,
      amount: zapAmountMilliSats,
      relays,
    });

    // 3. Generate a random keypair and sign the zap request
    const randomPrivKey = NostrTools.generateSecretKey();
    const randomPubKey = NostrTools.getPublicKey(randomPrivKey);
    const signedZapRequest = NostrTools.finalizeEvent(
      { ...unsignedZapRequest, pubkey: randomPubKey },
      randomPrivKey
    );

    // 4. Use signedZapRequest.id in your subscription filter
    const zapRequestString = encodeURIComponent(
      JSON.stringify(signedZapRequest)
    );
    const res = await fetch(
      `${zapEndpoint}?amount=${zapAmountMilliSats}&nostr=${zapRequestString}&comment=${encodeURIComponent(
        fullMessage
      )}`
    );
    const { pr: invoice } = await res.json();

    if (!invoice) throw new Error("Failed to fetch invoice from zap endpoint.");

    console.log("Invoice fetched:", invoice);

    document.getElementById("invoice-section").style.display = "block";
    document.getElementById("invoice-string").textContent = invoice;
    const qrContainer = document.getElementById("invoice-qr");
    qrContainer.innerHTML = "";
    new QRCode(qrContainer, {
      text: invoice,
      width: 250,
      height: 250,
      correctLevel: QRCode.CorrectLevel.M,
    });

    submitButton.textContent = "Message Created! Waiting for payment...";

    // Listen for zap receipt (robust: subscribe to all zap receipts for this pubkey, filter in JS)
    console.log("Listening for zap receipt...");
    const sub = pool.subscribeMany(
      [...relays],
      [{ kinds: [9735], "#p": [recipientHexPubkey] }],
      {
        onevent(event) {
          // Find the 'description' tag
          const descriptionTag = event.tags.find(
            (tag) => tag[0] === "description"
          );
          if (descriptionTag) {
            try {
              const descObj = JSON.parse(descriptionTag[1]);
              if (descObj.id === signedZapRequest.id) {
                console.log("Zap receipt received for our zap!", event);
                document.getElementById("invoice-section").style.display =
                  "none";
                submitButton.textContent = "Message Confirmed! Thank you!";
                submitButton.style.backgroundColor = "#22c55e";
                setTimeout(() => {
                  submitButton.textContent = originalButtonText;
                  submitButton.disabled = false;
                  submitButton.style.backgroundColor = "";
                  document.getElementById("contact-message").value = "";
                }, 5000);
                sub.close();
                pool.close(relays);
                return;
              }
            } catch (e) {
              console.warn("Failed to parse description tag JSON", e);
            }
          }
        },
      }
    );

    document.getElementById("close-invoice").addEventListener(
      "click",
      function () {
        document.getElementById("invoice-section").style.display = "none";
        submitButton.textContent = originalButtonText;
        submitButton.disabled = false;
        document.getElementById("contact-message").value = "";
        sub.close();
        pool.close(relays);
      },
      { once: true }
    );
  } catch (error) {
    console.error("Zap process failed:", error);
    alert(`Error: ${error.message}`);
    submitButton.textContent = originalButtonText;
    submitButton.disabled = false;
  }
  return false;
}

document.addEventListener("DOMContentLoaded", function () {
  // Populate about section
  populateAboutSection();

  const sections = [
    ["about", "about"],
    ["projects", "projects"],
    ["contributions", "projects"],
    ["videos", "videos"],
    ["education", "videos"],
    ["skills", "videos"],
    ["contact", "contact"],
  ];
  const navLinks = Array.from(document.querySelectorAll(".navbar-links a"));
  const navbar = document.querySelector(".navbar");
  const hero = document.querySelector(".hero");
  function onScroll() {
    let scrollPos = window.scrollY + 120;
    let active = null;
    for (const [id, navId] of sections) {
      const el = document.getElementById(id);
      if (el && el.offsetTop <= scrollPos) active = navId;
    }
    navLinks.forEach((link) => {
      link.classList.toggle(
        "active",
        link.getAttribute("href") === "#" + active
      );
    });
    if (navbar && navbar.classList.contains("menu-open")) {
      navbar.style.setProperty("--nav-fill", "1");
    } else if (navbar && hero) {
      const navHeight = navbar.offsetHeight;
      const pic = document.querySelector(".profile-pic");
      const socials = document.querySelector(".socials");
      let fill = 0;
      if (pic && socials) {
        const picRect = pic.getBoundingClientRect();
        const picCenter = picRect.top + picRect.height / 2;
        const contentBottom = Math.max(
          picRect.bottom,
          socials.getBoundingClientRect().bottom
        );
        const span = contentBottom - picCenter;
        if (contentBottom <= navHeight + 1) fill = 1;
        else if (picCenter < navHeight && span > 0) {
          fill = (navHeight - picCenter) / span;
        }
      }
      fill = Math.min(1, Math.max(0, fill));
      navbar.style.setProperty("--nav-fill", fill.toFixed(3));
      navbar.classList.toggle("is-past-hero", fill >= 1);
    }
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  onScroll();

  const burger = document.querySelector(".navbar-burger");
  const links = document.getElementById("navbar-links");

  function closeMobileMenu() {
    links.classList.remove("open");
    burger.classList.remove("open");
    burger.setAttribute("aria-expanded", "false");
    document.body.style.overflow = "";
    if (navbar) navbar.classList.remove("menu-open");
    onScroll();
  }

  function openMobileMenu() {
    links.classList.add("open");
    burger.classList.add("open");
    burger.setAttribute("aria-expanded", "true");
    document.body.style.overflow = "hidden";
    if (navbar) {
      navbar.classList.add("menu-open");
      navbar.style.setProperty("--nav-fill", "1");
    }
  }

  if (burger && links) {
    burger.addEventListener("click", function () {
      if (links.classList.contains("open")) {
        closeMobileMenu();
      } else {
        openMobileMenu();
      }
    });

    links.addEventListener("click", function (e) {
      if (e.target === links) {
        closeMobileMenu();
      }
    });
  }

  document.querySelectorAll("#navbar-links a").forEach((link) => {
    link.addEventListener("click", () => {
      if (links.classList.contains("open")) {
        closeMobileMenu();
      }
    });
  });

  let showAllProjects = false;

  function renderProjects() {
    const container = document.getElementById("projects-list");
    if (!container) return;
    if (!container.children.length && typeof projects !== "undefined") {
      projects.forEach((project, index) => {
        const card = document.createElement("article");
        card.className = index >= 4 ? "project-card is-extra" : "project-card";
        const titleHref = project.website !== "#" ? project.website : project.github;
        card.innerHTML = `
        <span class="project-kicker">${project.type}</span>
        <div class="project-heading">
          <h3>${
            titleHref && titleHref !== "#"
              ? `<a href="${titleHref}" target="_blank" rel="noopener">${project.name}</a>`
              : project.name
          }</h3>
          ${projectLinks(project.github)}
        </div>
        <p>${project.description}</p>
      `;
        container.appendChild(card);
      });
    }

    container.classList.toggle("show-all", showAllProjects);
    const toggleBtn = document.getElementById("toggle-projects");
    if (toggleBtn) {
      const total = container.querySelectorAll(".project-card").length;
      if (total > 4) {
        toggleBtn.hidden = false;
        toggleBtn.style.display = "block";
        toggleBtn.textContent = showAllProjects ? "Show less" : "Show more";
      } else {
        toggleBtn.hidden = true;
        toggleBtn.style.display = "none";
      }
    }
  }

  const onProjectsToggleReady = () => {
    const toggleBtn = document.getElementById("toggle-projects");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", function () {
        showAllProjects = !showAllProjects;
        renderProjects();
      });
    }
    renderProjects();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", onProjectsToggleReady);
  } else {
    onProjectsToggleReady();
  }

  function githubLinks(github) {
    const urls = Array.isArray(github) ? github : [github];
    return urls
      .filter((url) => url && url !== "#")
      .map(
        (url) =>
          `<a href="${url}" target="_blank" rel="noopener" aria-label="GitHub"><img src="images/github.svg?v=muted" alt=""></a>`
      )
      .join("");
  }

  function projectLinks(github) {
    const links = githubLinks(github);
    return links ? `<div class="project-links">${links}</div>` : "";
  }

  let showAllContributions = false;

  function renderContributions() {
    const container = document.getElementById("contributions-list");
    if (!container) return;
    if (!container.children.length && typeof contributions !== "undefined") {
      contributions.forEach((contribution, index) => {
        const card = document.createElement("article");
        card.className =
          index >= 2
            ? "project-card contribution-card is-extra"
            : "project-card contribution-card";
        const github = Array.isArray(contribution.github)
          ? contribution.github[0]
          : contribution.github;
        const titleHref =
          contribution.website !== "#" ? contribution.website : github;
        card.innerHTML = `
        <span class="project-kicker">${contribution.type}</span>
        <div class="project-heading">
          <h3>${
            titleHref && titleHref !== "#"
              ? `<a href="${titleHref}" target="_blank" rel="noopener">${contribution.name}</a>`
              : contribution.name
          }</h3>
          ${projectLinks(contribution.github)}
        </div>
        <p>${contribution.description}</p>
      `;
        container.appendChild(card);
      });
    }

    container.classList.toggle("show-all", showAllContributions);
    const toggleBtn = document.getElementById("toggle-contributions");
    if (toggleBtn) {
      const total = container.querySelectorAll(".contribution-card").length;
      if (total > 2) {
        toggleBtn.style.display = "block";
        toggleBtn.textContent = showAllContributions
          ? "Show less"
          : "Show more";
      } else {
        toggleBtn.style.display = "none";
      }
    }
  }

  const onContributionsToggleReady = () => {
    const toggleBtn = document.getElementById("toggle-contributions");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", function () {
        showAllContributions = !showAllContributions;
        renderContributions();
      });
    }
    renderContributions();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", onContributionsToggleReady);
  } else {
    onContributionsToggleReady();
  }

  let showAllVideos = false;

  function bindVideoCards(container) {
    container.querySelectorAll(".video-facade img").forEach((img) => {
      img.addEventListener("error", function () {
        if (this.dataset.fallback) return;
        this.dataset.fallback = "1";
        this.src = this.src.replace("maxresdefault.jpg", "hqdefault.jpg");
      });
    });

    container.querySelectorAll(".video-facade").forEach((button) => {
      button.addEventListener("click", function () {
        const iframe = document.createElement("iframe");
        iframe.src = `https://www.youtube-nocookie.com/embed/${this.dataset.embed}?autoplay=1&playsinline=1`;
        iframe.title = this.dataset.title;
        iframe.allow =
          "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
        iframe.allowFullscreen = true;
        this.replaceWith(iframe);
      });
    });
  }

  function renderVideos() {
    const container = document.getElementById("videos-list");
    if (!container) return;
    if (!container.children.length && typeof videos !== "undefined") {
      videos.forEach((video, index) => {
        const card = document.createElement("article");
        card.className = index >= 2 ? "video-card is-extra" : "video-card";
        card.innerHTML = `
        <button class="video-facade" type="button" data-embed="${video.embedId}" data-title="${video.title}" aria-label="Play ${video.title}">
          <img src="https://i.ytimg.com/vi/${video.embedId}/maxresdefault.jpg" alt="">
          <span class="video-play" aria-hidden="true"></span>
        </button>
        <span class="project-kicker">${video.event}</span>
        <h3>${video.title}</h3>
        <p>${video.description}</p>
        <noscript><p><a href="https://www.youtube.com/watch?v=${video.embedId}">Watch on YouTube</a></p></noscript>
      `;
        container.appendChild(card);
      });
    }

    if (!container.dataset.bound) {
      bindVideoCards(container);
      container.dataset.bound = "1";
    }

    container.classList.toggle("show-all", showAllVideos);
    const toggleBtn = document.getElementById("toggle-videos");
    if (toggleBtn) {
      const total = container.querySelectorAll(".video-card").length;
      if (total > 2) {
        toggleBtn.style.display = "block";
        toggleBtn.textContent = showAllVideos ? "Show less" : "Show more";
      } else {
        toggleBtn.style.display = "none";
      }
    }
  }

  const onVideosToggleReady = () => {
    const toggleBtn = document.getElementById("toggle-videos");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", function () {
        showAllVideos = !showAllVideos;
        renderVideos();
      });
    }
    renderVideos();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", onVideosToggleReady);
  } else {
    onVideosToggleReady();
  }

  // Live character counter for contact message
  const msgField = document.getElementById("contact-message");
  const charCounter = document.getElementById("char-counter");
  if (msgField && charCounter) {
    msgField.addEventListener("input", function () {
      const len = msgField.value.length;
      charCounter.textContent = `${len} / 200`;
      charCounter.style.color = len >= 180 ? "#ef4444" : "var(--muted)";
    });
  }

  document
    .getElementById("copy-invoice")
    .addEventListener("click", function () {
      const invoiceText = document.getElementById("invoice-string").textContent;
      navigator.clipboard
        .writeText(invoiceText)
        .then(() => {
          const copyBtn = document.getElementById("copy-invoice");
          const originalText = copyBtn.textContent;
          copyBtn.textContent = "Copied!";
          copyBtn.style.background = "#22c55e";
          setTimeout(() => {
            copyBtn.textContent = originalText;
            copyBtn.style.background = "";
          }, 2000);
        })
        .catch((err) => {
          console.error("Failed to copy: ", err);
          alert("Failed to copy invoice. Please copy it manually.");
        });
    });
});
