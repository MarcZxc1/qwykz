"""Exercise the generated local-auth SPA against its real running API."""
import sys
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

url, email, password = sys.argv[1:]
new_email = f"browser-{uuid4().hex}@example.com"

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True)
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("dialog", lambda dialog: dialog.accept())
    try:
        page.goto(url)
        page.locator('input[type="email"]').fill(email)
        page.locator('input[type="password"]').fill(password)
        page.get_by_role("button", name="Sign In", exact=True).click()
        expect(page.get_by_text("Users API authenticated", exact=False)).to_be_visible(timeout=20_000)
        page.get_by_role("button", name="Admin Panel").click()
        expect(page.get_by_role("heading", name="Admin dashboard")).to_be_visible()
        page.get_by_placeholder("Full name").fill("Browser Smoke User")
        page.get_by_placeholder("user@example.com").fill(new_email)
        page.get_by_placeholder("Password (min 8 chars)").fill("BrowserSmokePass123!")
        page.get_by_role("button", name="Create user", exact=True).click()
        row = page.get_by_role("row").filter(has_text=new_email)
        expect(row).to_be_visible(timeout=20_000)
        row.get_by_role("button", name="Promote").click()
        expect(row.get_by_role("button", name="Demote")).to_be_visible(timeout=20_000)
        row.get_by_role("button", name="Demote").click()
        expect(row.get_by_role("button", name="Promote")).to_be_visible(timeout=20_000)
        row.get_by_role("button", name="Delete").click()
        expect(row).to_have_count(0, timeout=20_000)
        page.get_by_role("button", name="Back").click()
        page.get_by_role("button", name="Sign Out").click()
        expect(page.get_by_role("button", name="Sign In", exact=True)).to_be_visible()
        assert not errors, errors
        print("Browser sign-in, authenticated API, admin create/promote/demote/delete, sign-out passed")
    finally:
        browser.close()
