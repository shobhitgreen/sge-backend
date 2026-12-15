# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Public website:** Visitors learn about Shobhit Green Energy, its compressed biogas projects, and its organic fertilizer products. Prospective customers and partners can make enquiries. Customers can sign in to place supported orders and check their status.
- **Staff admin panel:** Staff members manage website content, customer accounts, orders, enquiries, and blog comments in the areas they are permitted to access. The Super Admin manages staff accounts and grants permissions.

## Product Purpose

Give visitors a clear path from learning about the company to finding a product or sending an enquiry. Give staff one place to keep the website current and carry out the work that follows an order, enquiry, or comment.

## Operating Context

- The public website is maintained in the separate `sge-website` repository. This repository contains the API and the staff admin panel. Integration of newly built backend features into the public website is deferred.
- Staff can save supported content as a Draft and publish it when it is ready for the website. Orders, enquiries, and comment moderation have their own operational states.
- The admin panel and API run together. The backend enforces each staff member's view and edit permissions.

## Capabilities and Constraints

- Public content includes Products, Projects, Gallery Albums, Blog Posts, FAQs, and Team Members. Catalog products may be Orderable or Display-only. An Orderable Product can have multiple Pack sizes.
- The backend supports customer accounts, cart and checkout, Cash on Delivery, and order tracking. Staff can manage fulfilment and keep internal order notes.
- Staff can read and handle enquiries and add internal notes. Blog comments await staff approval before appearing publicly. Comments from Deactivated Customers are hidden.

## Brand Commitments

Use the company name **Shobhit Green Energy**. Use the project glossary for domain terms, especially where a Staff member, a Customer, and a public-facing Team Member represent different people.

## Evidence on Hand

- `GLOSSARY.md` defines the domain terms and roles.
- `README.md` describes the application, workflows, and integration boundaries.
- `content/seed/` contains the existing company content imported by the backend, including products, projects, FAQs, and articles.

## Product Principles

- Give visitors a clear next action for the product or information they are seeking.
- Make an item's current state and available actions easy for staff to understand.
- Keep Draft content, private notes, and account details within their intended audience.
- Use existing company content and domain terms as the source for public claims and labels.
