import { useState } from 'react';
import './App.css';

export default function App() {
  const [count, setCount] = useState<number>(0);

  return (
    <div className="app">
      <div className="counter-container">
        <h1>Simple Counter</h1>
        <div className="count-display">{count}</div>
        <div className="button-group">
          <button onClick={() => setCount(count - 1)} className="btn btn-decrement">
            -
          </button>
          <button onClick={() => setCount(0)} className="btn btn-reset">
            Reset
          </button>
          <button onClick={() => setCount(count + 1)} className="btn btn-increment">
            +
          </button>
        </div>
      </div>
    </div>
  );
}
