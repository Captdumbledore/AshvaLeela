import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "../components/ui/Button";
import { Chip } from "../components/ui/Chip";
import { Modal } from "../components/ui/Modal";
import { Searchbar } from "../components/ui/Searchbar";
import { StatusBadge } from "../components/ui/StatusBadge";

describe("Stitch UI primitives", () => {
  it("renders Button variants with Stitch data-component-id attributes", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
      <div>
        <Button onClick={onClick}>Reserve Seats</Button>
        <Button variant="secondary">View Details</Button>
        <Button disabled>Sold Out</Button>
        <Button variant="icon" aria-label="Save event" icon="bookmark_border" />
        <Button variant="with-icon" icon="confirmation_number">
          Find Tickets
        </Button>
      </div>,
    );

    const primary = screen.getByRole("button", { name: "Reserve Seats" });
    expect(primary).toHaveAttribute("data-component-id", "button-primary");
    await user.click(primary);
    expect(onClick).toHaveBeenCalledTimes(1);

    expect(screen.getByRole("button", { name: "View Details" })).toHaveAttribute(
      "data-component-id",
      "button-secondary",
    );
    expect(screen.getByRole("button", { name: "Sold Out" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save event" })).toHaveAttribute(
      "data-component-id",
      "button-icon",
    );
    expect(screen.getByRole("button", { name: /Find Tickets/ })).toHaveAttribute(
      "data-component-id",
      "button-with-icon",
    );
  });

  it("renders Chip filter and dismissible input variants", async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();

    render(
      <div>
        <Chip selected>All Events</Chip>
        <Chip icon="music_note">Live Music</Chip>
        <Chip variant="input" onDismiss={onDismiss}>
          Mumbai
        </Chip>
      </div>,
    );

    expect(screen.getByRole("button", { name: "All Events" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: /Live Music/ })).toHaveAttribute(
      "data-component-id",
      "chip-with-icon",
    );

    await user.click(screen.getByRole("button", { name: "Remove Mumbai" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("submits trimmed query from Searchbar", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const onChange = vi.fn();

    render(<Searchbar value="  Symphony  " onChange={onChange} onSubmit={onSubmit} />);
    await user.click(screen.getByRole("button", { name: "Submit search" }));
    expect(onSubmit).toHaveBeenCalledWith("Symphony");
  });

  it("renders StatusBadge for all backend event and booking statuses", () => {
    render(
      <div>
        <StatusBadge status="ON_SALE" />
        <StatusBadge status="SELLING_FAST" />
        <StatusBadge status="SOLD_OUT" />
        <StatusBadge status="DRAFT" />
        <StatusBadge status="CANCELLED" />
        <StatusBadge status="CONFIRMED" />
      </div>,
    );

    expect(screen.getByText("On Sale")).toBeInTheDocument();
    expect(screen.getByText("Selling Fast")).toBeInTheDocument();
    expect(screen.getByText("Sold Out")).toBeInTheDocument();
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
  });

  it("opens and closes Modal via close button and Escape key", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    const { rerender } = render(
      <Modal open={false} onClose={onClose} title="Cancel Booking?">
        <p>Body</p>
      </Modal>,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    rerender(
      <Modal open={true} onClose={onClose} title="Cancel Booking?">
        <p>Body</p>
      </Modal>,
    );
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("button", { name: "Close" }).className).toContain("focus-visible:outline");
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("applies visible keyboard focus styles on interactive UI primitives", () => {
    render(
      <div>
        <Button>Action</Button>
        <Chip>Category</Chip>
        <Searchbar value="" onChange={vi.fn()} onSubmit={vi.fn()} />
      </div>,
    );

    expect(screen.getByRole("button", { name: "Action" }).className).toContain(
      "focus-visible:outline",
    );
    expect(screen.getByRole("button", { name: "Category" }).className).toContain(
      "focus-visible:outline",
    );
    expect(screen.getByRole("button", { name: "Submit search" }).className).toContain(
      "focus-visible:outline",
    );
  });
});
