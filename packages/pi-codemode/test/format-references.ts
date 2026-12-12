import dedent from "dedent";

export const referenceCases = [
	{
		name: "Object map keys show contents and preserve identity across maps",
		code:
			'const a = { id: 1 }, b = { id: 1 };\ntext({ first: new Map([[a, "A"], [b, "B"]]), again: new Map([[a, "same key"]]) })',
		expected: dedent`
			first: Map(2)
			  #1:
			    key.id: 1
			    value: "A"
			  #2:
			    key.id: 1
			    value: "B"
			again: Map(1)
			  #1:
			    key: [Ref $.first.#1.key]
			    value: "same key"
		`,
	},
	{
		name: "Array and class map keys show structure without changing primitive keys",
		code: dedent`
			class Resource { id = 7; scope = "editor"; }
			text(new Map([["simple", 42], [new Resource(), { active: true }], [[1, 2], "coordinates"]]))
		`,
		expected: dedent`
			Map(3)
			simple: 42
			#1:
			  key: Resource
			    id: 7
			    scope: "editor"
			  value.active: true
			#2:
			  key: Array(2)
			    0: 1
			    1: 2
			  value: "coordinates"
		`,
	},
	{
		name: "Same-description symbol keys keep their identity across maps and fields",
		code: dedent`
			const first = Symbol("tag");
			const second = Symbol("tag");
			text({ map: new Map([[first, 1], [second, 2]]), fields: { [second]: 3, [first]: 4 } });
		`,
		expected: dedent`
			map: Map(2)
			  [Symbol(tag)#1]: 1
			  [Symbol(tag)#2]: 2
			fields:
			  [Symbol(tag)#2]: 3
			  [Symbol(tag)#1]: 4
		`,
	},
	{
		name: "Symbol identity is shared by values, boxed symbols, map keys and property keys",
		code: dedent`
			const id = Symbol("id");
			text([id, id, Symbol("id"), Object(id), new Map([[id, id]]), { [id]: id }])
		`,
		expected: dedent`
			Array(6)
			0: Symbol(id)#1
			1: Symbol(id)#1
			2: Symbol(id)#2
			3: Symbol(Symbol(id)#1)
			4: Map(1)
			  [Symbol(id)#1]: Symbol(id)#1
			5[Symbol(id)#1]: Symbol(id)#1
		`,
	},
	{
		name: "Cycle versus a shared sibling",
		code: dedent`
			const shared = { n: 1 };
			const root = { left: shared, right: shared };
			root.self = root;
			text(root)
		`,
		expected: dedent`
			left.n: 1
			right: [Ref $.left]
			self: [Circular $]
		`,
	},
	{
		name: "References point to the first occurrence, not an equal copy or a later alias",
		code: dedent`
			const shared = { id: 1 };
			const copy = { ...shared };
			text({ "a.b": [shared], copy, again: shared, items: [shared, copy] })
		`,
		expected: dedent`
			["a.b"]: Array(1)
			  0.id: 1
			copy.id: 1
			again: [Ref $["a.b"].0]
			items: Array(2)
			  0: [Ref $["a.b"].0]
			  1: [Ref $.copy]
		`,
	},
	{
		name: "Circular targets keep the full path across headings and compressed fields",
		code: dedent`
			const root = { branch: { "a.b": [{}] } };
			const node = root.branch["a.b"][0];
			node.parent = root.branch;
			node.self = node;
			node.links = new Set([root, node]);
			text(root)
		`,
		expected: dedent`
			branch["a.b"]: Array(1)
			  0:
			    parent: [Circular $.branch]
			    self: [Circular $.branch["a.b"].0]
			    links: Set(2)
			      0: [Circular $]
			      1: [Circular $.branch["a.b"].0]
		`,
	},
	{
		name: "Self references inside map keys and values identify the correct target",
		code: dedent`
			const key = {};
			key.self = key;
			const value = [{}];
			value[0].parent = value;
			text(new Map([[key, value]]))
		`,
		expected: dedent`
			Map(1)
			#1:
			  key.self: [Circular $.#1.key]
			  value: Array(1)
			    0.parent: [Circular $.#1.value]
		`,
	},
	{
		name: "Map entries and equally named own properties have distinct paths",
		code: dedent`
			const entry = { n: 1 };
			const own = { n: 2 };
			const map = new Map([["color", entry]]);
			map.color = own;
			text({ map, entry, own })
		`,
		expected: dedent`
			map: Map(1)
			  color.n: 1
			  [Own].color.n: 2
			entry: [Ref $.map.color]
			own: [Ref $.map[Own].color]
		`,
	},
	{
		name: "A failed group leaves no references to discarded children",
		code: dedent`
			const shared = { n: 1 };
			const target = Object.assign(function run() {}, { shared, fail: true });
			const broken = new Proxy(target, {
				getOwnPropertyDescriptor(obj, key) {
					if (key === "fail") throw Error("unreadable");
					return Reflect.getOwnPropertyDescriptor(obj, key);
				},
			});
			text({ broken, shared, again: shared })
		`,
		expected: dedent`
			broken: [Uninspectable]
			shared.n: 1
			again: [Ref $.shared]
		`,
	},
	{
		name: "map containing itself as key and value",
		code: "const m = new Map(); m.set(m, m); text(m)",
		expected: "Map(1)\n#1:\n  key: [Circular $]\n  value: [Circular $]",
	},
];
