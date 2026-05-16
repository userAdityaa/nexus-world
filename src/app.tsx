import { Route, Switch } from "wouter";
import Index from "./pages/index";
import RoomPage from "./pages/room";
import { Provider } from "./components/provider";

function App() {
	return (
		<Provider>
			<Switch>
				<Route path="/" component={Index} />
				<Route path="/room/:code" component={RoomPage} />
			</Switch>
		</Provider>
	);
}

export default App;
