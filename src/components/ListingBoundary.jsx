import { Component } from 'react';

/** Around one listing: when it cannot be drawn, `instead` stands in its place and the rest of the page stays. */
export default class ListingBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { broken: false };
  }

  static getDerivedStateFromError() {
    return { broken: true };
  }

  render() {
    return this.state.broken ? this.props.instead : this.props.children;
  }
}
